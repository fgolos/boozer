import * as cheerio from 'cheerio'
import type { Cheerio } from 'cheerio'
import type { AnyNode } from 'domhandler'
import { matchOffer, parseQuery, tokenize } from '../match'
import { normalizeText, parseAbv, parsePrice, parseSize } from '../normalize'
import { storeIdFromName, STORES } from '../stores'
import type { Channel, Offer } from '../types'
import { absoluteUrl, fetchText, SourceError, type SearchPayload, type SourceAdapter } from './http'

const BASE = 'https://smartakcija.lt'
const MAX_PRODUCT_PAGES = 4
const MIN_REQUEST_GAP_MS = 1_500
const FRESHNESS_MS = 48 * 60 * 60 * 1000
const MAX_PROMO_VALIDITY_MS = 90 * 24 * 60 * 60 * 1000
const PRODUCT_VARIANT_MARKERS = [
  'zero',
  'diet',
  'light',
  'spritz',
  'gift',
  'dovanu',
  'rinkin',
  'taure',
  'stikline',
  'set',
  'bundle',
  'multipack',
  'black',
  'gold',
  'white',
  'dark',
  'pink',
  'spiced',
  'smokey',
  'smoked',
  'neptunia',
  'amazonia',
  'lunar',
  'orbium',
  'flora',
  'adora',
  'reserve',
  'cask',
  'barrel',
]

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type SmartAkcijaChannel = Channel | 'unknown'

export type SmartAkcijaOffer = Omit<Offer, 'channel'> & {
  channel: SmartAkcijaChannel
  ean: string | null
  observedAt: string | null
  validUntil: string | null
  retailerUrl: string | null
  provenanceUrl: string
  promotional: boolean
  trusted: boolean
  rejectionReasons: string[]
}

export type SmartAkcijaSearchResult = {
  offers: SmartAkcijaOffer[]
  rejected: SmartAkcijaOffer[]
  /** Matching product pages selected from the search results (capped). */
  productPages: number
  /** Matching products on the search page; more than `productPages` means unread products were skipped. */
  matchedProducts: number
  requestCount: number
  durationMs: number
  warning?: string
}

type JsonLdOffer = {
  price?: string | number
  url?: string
  availability?: string
}

type ProductJsonLd = {
  '@type'?: string | string[]
  name?: string
  url?: string
  image?: string
  gtin?: string
  gtin8?: string
  gtin12?: string
  gtin13?: string
  offers?: { offers?: JsonLdOffer[] } | JsonLdOffer | JsonLdOffer[]
}

type ProductLink = { title: string; url: string }

const RETAILER_ALIASES: Record<string, string> = {
  maxima: 'maxima',
  barbora: 'maxima',
  iki: 'iki',
  lastmile: 'iki',
  rimi: 'rimi',
  promo: 'epromo',
  epromo: 'epromo',
  'promo cash carry': 'epromo',
  gruste: 'gruste',
  aibe: 'aibe',
  vynoteka: 'vynoteka',
}

const RETAILER_NAMES: Record<string, string> = {
  maxima: 'Maxima / Barbora',
  iki: 'Iki',
  rimi: 'Rimi',
  epromo: 'Promo Cash&Carry',
  gruste: 'Grustė',
  aibe: 'Aibė',
  vynoteka: 'Vynoteka',
}

const ONLINE_HOSTS = [
  'barbora.lt',
  'lastmile.lt',
  'rimi.lt',
  'epromo.lt',
  'vynoteka.lt',
  'aibe.lt',
]

function isProductType(type: ProductJsonLd['@type']): boolean {
  return (Array.isArray(type) ? type : [type]).some((value) => value?.toLowerCase() === 'product')
}

export function matchesSmartAkcijaProduct(query: string, title: string): boolean {
  const parsedQuery = parseQuery(query)
  if (!matchOffer(parsedQuery, title)) return false

  if (hasUnrequestedVariant(parsedQuery.tokens, title)) return false

  const requestedSize = parsedQuery.size
  if (!requestedSize) return true
  const productSize = parseSize(title)
  return (
    productSize?.volumeL === requestedSize.volumeL &&
    productSize.packCount === requestedSize.packCount
  )
}

function hasUnrequestedVariant(queryTokens: string[], title: string): boolean {
  const titleTokens = tokenize(title)
  return PRODUCT_VARIANT_MARKERS.some(
    (marker) =>
      titleTokens.some((token) => token.startsWith(marker)) &&
      !queryTokens.some((token) => token.startsWith(marker)),
  )
}

function productJsonLd($: cheerio.CheerioAPI): ProductJsonLd {
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    const source = $(script).text()
    if (!source.trim()) continue
    let value: unknown
    try {
      value = JSON.parse(source)
    } catch (error) {
      throw new SourceError('format', `Invalid SmartAkcija JSON-LD: ${error instanceof Error ? error.message : String(error)}`)
    }
    const entries = Array.isArray(value) ? value : [value]
    for (const entry of entries) {
      if (entry && typeof entry === 'object' && isProductType((entry as ProductJsonLd)['@type'])) {
        return entry as ProductJsonLd
      }
      const graph = entry && typeof entry === 'object' ? (entry as { '@graph'?: unknown[] })['@graph'] : null
      if (Array.isArray(graph)) {
        const product = graph.find(
          (item) => item && typeof item === 'object' && isProductType((item as ProductJsonLd)['@type']),
        )
        if (product) return product as ProductJsonLd
      }
    }
  }
  throw new SourceError('structure', 'SmartAkcija product page has no Product JSON-LD')
}

function jsonLdOffers(product: ProductJsonLd): JsonLdOffer[] {
  const offers = product.offers
  if (Array.isArray(offers)) return offers
  if (!offers) return []
  if ('offers' in offers && Array.isArray(offers.offers)) return offers.offers
  return [offers as JsonLdOffer]
}

function normalizedUrl(href: string | undefined, base: string): string | null {
  return absoluteUrl(href, base)
}

function sameOfferUrl(left: string | undefined, right: string | null, base: string): boolean {
  if (!left || !right) return false
  return normalizedUrl(left, base) === right
}

function observationTime(text: string, now: Date): string | null {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text)
  const dotted = /(\d{2})\.(\d{2})\.(\d{4})/.exec(text)
  if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  if (dotted) return validDate(Number(dotted[3]), Number(dotted[2]), Number(dotted[1]))

  const value = normalizeText(text)
  const relative = /pries\s+(\d+)\s*(min(?:ute|minut)?|val(?:and|andz)?|dien(?:a|as|u)?|d)\b/.exec(value)
  if (relative) {
    const amount = Number(relative[1])
    const unit = relative[2]
    const multiplier = unit.startsWith('min') ? 60_000 : unit.startsWith('val') ? 3_600_000 : 86_400_000
    return new Date(now.getTime() - amount * multiplier).toISOString()
  }
  return null
}

function validDate(year: number, month: number, day: number, endOfDay = false): string | null {
  const date = new Date(
    Date.UTC(year, month - 1, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0),
  )
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.toISOString()
}

function promotionExpiry(text: string, now: Date): string | null {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text)
  const dotted = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(text)
  if (iso) return validDate(Number(iso[1]), Number(iso[2]), Number(iso[3]), true)
  if (dotted) return validDate(Number(dotted[3]), Number(dotted[2]), Number(dotted[1]), true)

  const short = /(\d{1,2})\.(\d{1,2})(?!\.)/.exec(text)
  if (!short) return null
  const day = Number(short[1])
  const month = Number(short[2])
  let year = now.getUTCFullYear()
  let date = validDate(year, month, day, true)
  if (!date) return null
  if (new Date(date).getTime() < now.getTime()) {
    year += 1
    date = validDate(year, month, day, true)
  }
  return date
}

function retailerIdentity(dataStore: string | undefined, name: string): { id: string; name: string } {
  const source = normalizeText(dataStore || name)
  const key = Object.keys(RETAILER_ALIASES).find((alias) => source.includes(alias)) ?? ''
  const id = RETAILER_ALIASES[key] ?? storeIdFromName(name)
  return { id, name: RETAILER_NAMES[id] ?? STORES[id]?.name ?? name.trim() }
}

function channelFor(url: string | null): SmartAkcijaChannel {
  if (!url) return 'unknown'
  const parsed = new URL(url)
  if (parsed.hostname === new URL(BASE).hostname && parsed.pathname.startsWith('/akciju-leidiniai/')) return 'unknown'
  if (ONLINE_HOSTS.some((host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`))) return 'online'
  return 'unknown'
}

function excludedRetailer(dataStore: string | undefined, name: string, url: string | null): boolean {
  const identity = normalizeText(`${dataStore ?? ''} ${name}`)
  const host = url ? new URL(url).hostname : ''
  return /\b(bolt|wolt)\b/.test(identity) || host === 'bolt.eu' || host.endsWith('.bolt.eu') || host === 'wolt.com' || host.endsWith('.wolt.com')
}

function isFresh(observedAt: string | null, now: Date): boolean {
  if (!observedAt) return false
  const age = now.getTime() - new Date(observedAt).getTime()
  return age >= 0 && age <= FRESHNESS_MS
}

function promotionIsCurrent(validUntil: string | null, now: Date): boolean {
  if (!validUntil) return false
  const end = Date.parse(validUntil)
  const remaining = end - now.getTime()
  return remaining >= 0 && remaining <= MAX_PROMO_VALIDITY_MS
}

function rawRetailerName(card: Cheerio<AnyNode>): string {
  const name = card.find('.store-price-card__name').first().clone()
  name.find('.store-price-card__icon, .store-price-card__leaflet-badge').remove()
  return name.text().replace(/\s+/g, ' ').trim()
}

export function parseSmartAkcijaProduct(html: string, provenanceUrl: string, now = new Date()): SmartAkcijaOffer[] {
  const $ = cheerio.load(html)
  const product = productJsonLd($)
  const title = product.name?.trim()
  if (!title) throw new SourceError('structure', 'SmartAkcija Product JSON-LD has no name')
  const size = parseSize(title)
  const ean = product.gtin13 ?? product.gtin12 ?? product.gtin8 ?? product.gtin ?? null
  const schemaOffers = jsonLdOffers(product)

  return $('.store-price-card').toArray().map((element) => {
    const card = $(element)
    const anchor = card.find('a[href]').first()
    const retailerUrl = normalizedUrl(anchor.attr('href'), provenanceUrl)
    const rawName = rawRetailerName(card)
    const identity = retailerIdentity(card.find('[data-store]').attr('data-store'), rawName)
    const price = parsePrice(card.find('.store-price-card__price').first().text())
    const regularPrice = parsePrice(card.find('.store-price-card__reg').first().text())
    const updateText = card.find('.store-price-card__updated').first().text()
    const observedAt = observationTime(updateText, now)
    const validityText = card.find('.store-price-card__valid-to').first().text()
    const validUntil = promotionExpiry(validityText, now)
    const classes = card.attr('class') ?? ''
    const promotional =
      /\bhas-promo\b|\bstore-price-card--leaflet\b/.test(classes) ||
      regularPrice != null ||
      card.find('.store-price-card__cond-promo').length > 0
    const schemaOffer = schemaOffers.find((offer) => {
      const schemaPrice = Number(offer.price)
      return schemaPrice === price && sameOfferUrl(offer.url, retailerUrl, provenanceUrl)
    })
    const reasons: string[] = []

    if (price == null || price <= 0) reasons.push('invalid-price')
    if (!retailerUrl) reasons.push('missing-retailer-url')
    if (!schemaOffer) reasons.push('missing-structured-offer')
    if (!size) reasons.push('unknown-volume')
    if (!observedAt) reasons.push('undated')
    else if (!isFresh(observedAt, now)) reasons.push(new Date(observedAt).getTime() > now.getTime() ? 'future-observation' : 'stale')
    if (promotional && !promotionIsCurrent(validUntil, now)) reasons.push(validUntil ? 'expired-or-distant-promotion' : 'promotion-validity-unknown')
    if (excludedRetailer(card.find('[data-store]').attr('data-store'), rawName, retailerUrl)) reasons.push('excluded-retailer')

    const isInStock = schemaOffer?.availability?.toLowerCase().endsWith('/instock') ?? false
    if (schemaOffer && !schemaOffer.availability) reasons.push('availability-unknown')
    else if (schemaOffer && !isInStock) reasons.push('not-in-stock')

    return {
      storeId: identity.id,
      storeName: identity.name,
      sourceId: 'smartakcija',
      title,
      url: retailerUrl,
      urlKind: retailerUrl?.startsWith(`${BASE}/`) ? 'website' : 'product',
      imageUrl: absoluteImage(product.image, provenanceUrl),
      price: price ?? 0,
      regularPrice: regularPrice != null && regularPrice > (price ?? 0) ? regularPrice : null,
      volumeL: size?.volumeL ?? null,
      packCount: size?.packCount ?? 1,
      abv: parseAbv(title),
      inStock: isInStock,
      stockEvidence: schemaOffer?.availability ? 'reported' : 'unknown',
      channel: channelFor(retailerUrl),
      updatedAt: observedAt,
      ean,
      observedAt,
      validUntil,
      retailerUrl,
      provenanceUrl,
      promotional,
      trusted: reasons.length === 0,
      rejectionReasons: reasons,
    }
  })
}

function absoluteImage(src: string | undefined, base: string): string | null {
  return absoluteUrl(src, base)
}

/** Matching product links to read (at most MAX_PRODUCT_PAGES) and how many matched before capping. */
export function parseSmartAkcijaSearchResults(html: string, query: string): { links: ProductLink[]; matched: number } {
  const $ = cheerio.load(html)
  if (!normalizeText($('h1').first().text()).includes('paieska')) {
    throw new SourceError('structure', 'SmartAkcija search page is missing its expected results heading')
  }
  const found = new Map<string, ProductLink>()
  $('a.pcard-name-link[href^="/product/"]').each((_, element) => {
    const link = $(element)
    const title = link.text().replace(/\s+/g, ' ').trim()
    const url = absoluteUrl(link.attr('href'), BASE)
    if (!url || new URL(url).origin !== BASE || !matchesSmartAkcijaProduct(query, title)) return
    found.set(url, { title, url })
  })
  return { links: [...found.values()].slice(0, MAX_PRODUCT_PAGES), matched: found.size }
}

export async function searchSmartAkcijaPrototype(query: string, signal: AbortSignal): Promise<SmartAkcijaSearchResult> {
  const started = performance.now()
  const searchUrl = `${BASE}/?q=${encodeURIComponent(query)}`
  let requestCount = 0
  let warning: string | undefined
  const fetchOptions = {
    viaProxy: true,
    onFallback: (proxyErr: Error) => {
      warning = `Residential proxy failed (${proxyErr.message}); used a direct connection instead.`
    },
  }
  signal.throwIfAborted()
  requestCount += 1
  const searchHtml = await fetchText(searchUrl, signal, 'text/html', fetchOptions)
  const { links, matched } = parseSmartAkcijaSearchResults(searchHtml, query)
  const parsedQuery = parseQuery(query)
  const parsedOffers: SmartAkcijaOffer[] = []

  for (const link of links) {
    await delay(MIN_REQUEST_GAP_MS)
    signal.throwIfAborted()
    requestCount += 1
    const html = await fetchText(link.url, signal, 'text/html', fetchOptions)
    for (const offer of parseSmartAkcijaProduct(html, link.url)) {
      if (!matchOffer(parsedQuery, offer.title)) {
        offer.rejectionReasons.push('product-name-mismatch')
      } else if (parsedQuery.size && (offer.volumeL !== parsedQuery.size.volumeL || offer.packCount !== parsedQuery.size.packCount)) {
        offer.rejectionReasons.push('volume-mismatch')
      } else if (hasUnrequestedVariant(parsedQuery.tokens, offer.title)) {
        offer.rejectionReasons.push('product-variant-mismatch')
      }
      offer.trusted = offer.rejectionReasons.length === 0
      parsedOffers.push(offer)
    }
  }

  const offers = parsedOffers.filter((offer) => offer.trusted)
  const rejected = parsedOffers.filter((offer) => !offer.trusted)
  return {
    offers,
    rejected,
    productPages: links.length,
    matchedProducts: matched,
    requestCount,
    durationMs: Math.round(performance.now() - started),
    ...(warning ? { warning } : {}),
  }
}

export function isSameSmartAkcijaOffer(left: SmartAkcijaOffer, right: Offer): boolean {
  if (left.storeId !== right.storeId || left.channel !== right.channel) return false
  if (left.volumeL !== right.volumeL || left.packCount !== right.packCount) return false
  const leftTokens = new Set(tokenize(left.title))
  const rightTokens = new Set(tokenize(right.title))
  return leftTokens.size === rightTokens.size && [...leftTokens].every((token) => rightTokens.has(token))
}

export const smartakcijaPrototype = {
  id: 'smartakcija-prototype',
  name: 'SmartAkcija (evaluation only)',
  search: searchSmartAkcijaPrototype,
}

export const SMARTAKCIJA_FRESHNESS_MS = FRESHNESS_MS

const INCLUDED_RETAILERS = new Set(['epromo', 'vynoteka'])

function isCachedSmartAkcijaOfferFresh(offer: Offer, now: Date): boolean {
  if (!offer.updatedAt) return false
  const observedAt = Date.parse(offer.updatedAt)
  const age = now.getTime() - observedAt
  if (!Number.isFinite(observedAt) || age < 0 || age > FRESHNESS_MS) return false
  if (!offer.promotional) return true
  const validUntil = offer.validUntil ? Date.parse(offer.validUntil) : Number.NaN
  return Number.isFinite(validUntil) && validUntil >= now.getTime()
}

export function mapSmartAkcijaOffer(offer: SmartAkcijaOffer): Offer | null {
  if (!INCLUDED_RETAILERS.has(offer.storeId) || offer.channel !== 'online') return null
  const isPromoEstimate = offer.storeId === 'epromo'
  return {
    ...offer,
    sourceId: 'smartakcija',
    channel: isPromoEstimate ? 'offline' : 'online',
    ...(isPromoEstimate ? { originalChannel: 'online', shelfPriceEstimate: true, stockEvidence: 'inferred' } : {}),
  }
}

/**
 * Converts a SmartAkcija pipeline result into the payload Scout serves (trusted Vynoteka/Promo offers only).
 * Matching products beyond the page cap were not read, so the result is then incomplete.
 */
export function toSmartAkcijaPayload({ offers, productPages, matchedProducts, warning }: SmartAkcijaSearchResult): SearchPayload {
  const mappedOffers = offers.flatMap((offer) => {
    const mapped = mapSmartAkcijaOffer(offer)
    return mapped ? [mapped] : []
  })
  const truncated = matchedProducts > productPages
  const warnings = [
    truncated && `only ${productPages} of ${matchedProducts} matching products were read; offers on the others may be missing`,
    warning,
  ].filter((w): w is string => Boolean(w))
  return {
    offers: mappedOffers,
    ...(warnings.length ? { warning: warnings.join('; ') } : {}),
    ...(truncated ? { incomplete: true } : {}),
    extraction: { listings: productPages, parsed: mappedOffers.length, unreadable: 0, missingAvailability: 0 },
  }
}

export const smartakcija: SourceAdapter = {
  id: 'smartakcija',
  name: 'SmartAkcija',
  timeoutMs: 20_000,
  // 2: entries record capped product pages as incomplete; older ones could not, so they are not reused.
  cacheVersion: 2,
  isOfferFresh: isCachedSmartAkcijaOfferFresh,
  async search(query, signal) {
    return toSmartAkcijaPayload(await searchSmartAkcijaPrototype(query, signal))
  },
}
