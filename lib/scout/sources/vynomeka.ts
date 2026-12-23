import * as cheerio from 'cheerio'
import type { Cheerio } from 'cheerio'
import type { AnyNode, Element, ParentNode, Text } from 'domhandler'
import { normalizeText, parseAbv, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { absoluteUrl, extractionPayload, fetchText, type SearchPayload, type SourceAdapter } from './http'

const BASE = 'https://www.vynomeka.lt'
/** Search pages hold 32 listings; page size and sort (most expensive first) are session-only settings. */
export const VYNOMEKA_PAGE_SIZE = 32
export const VYNOMEKA_MAX_PAGES = 4

const isText = (node: AnyNode | null): node is Text => node?.type === 'text'
const hasChildren = (node: AnyNode | null): node is ParentNode => node != null && 'children' in node
const isTag = (node: AnyNode | null, name: string): node is Element => node != null && 'name' in node && node.name === name

/** Text nodes containing digits, in document order. */
function numericFragments(nodes: AnyNode[], out: Text[] = []): Text[] {
  for (const node of nodes) {
    if (isText(node)) {
      if (/\d/.test(node.data)) out.push(node)
    } else if (hasChildren(node)) {
      numericFragments(node.children, out)
    }
  }
  return out
}

const stripCurrency = (text: string) => text.replace(/[\s\u00a0]+|€|eur/gi, '')

/**
 * Prices are rendered as `19<sup>95</sup>&nbsp;<span>€</span>`, so naive text parsing would read 1995.
 * Accepts only that split form (whole euros as direct text, then a direct two-digit `<sup>`) or a single
 * decimal fragment such as `19.95`/`19,95`. Any other arrangement of numeric fragments is ambiguous and
 * returns null, so the listing is reported as unreadable instead of being priced 100x too high.
 */
export function parseVynomekaPrice(el: Cheerio<AnyNode>): number | null {
  const root = el[0]
  if (!root || !hasChildren(root)) return null
  const fragments = numericFragments(root.children)
  if (fragments.length === 1) {
    const m = /^(\d+)[.,](\d{2})$/.exec(stripCurrency(fragments[0].data))
    return m ? Number(m[1]) + Number(m[2]) / 100 : null
  }
  if (fragments.length !== 2) return null
  const [euros, cents] = fragments
  const sup = cents.parent
  const split =
    euros.parent === root &&
    isTag(sup, 'sup') &&
    sup.parent === root &&
    /^\d+$/.test(stripCurrency(euros.data)) &&
    /^\d{2}$/.test(cents.data.trim())
  return split ? Number(stripCurrency(euros.data)) + Number(cents.data.trim()) / 100 : null
}

export function parseVynomeka(html: string): Offer[] {
  return extractVynomeka(html).offers
}

export function extractVynomeka(html: string) {
  const $ = cheerio.load(html)
  const store = getStore('vynomeka')
  const offers: Offer[] = []
  const cards = $('.product-list .product-item[data-pid]')
  let unreadable = 0
  let missingAvailability = 0
  cards.each((_, el) => {
    const card = $(el)
    const link = card.find('a.item-title').first()
    const title = (link.find('span[content]').attr('content') ?? link.text()).trim()
    const url = absoluteUrl(link.attr('href'), BASE)
    const price = parseVynomekaPrice(card.find('strong.price').first())
    if (!title || !url || price == null || price <= 0) {
      unreadable++
      return
    }
    const oldPrice = parseVynomekaPrice(card.find('s.old-price').first())
    const inStock = card.find('.in-stock-icon').length > 0
    if (!inStock) missingAvailability++
    const size = parseSize(title)
    offers.push({
      storeId: 'vynomeka',
      storeName: store.name,
      sourceId: 'vynomeka',
      title,
      url,
      urlKind: 'product',
      imageUrl: absoluteUrl(card.find('.item-image-wrapper img').first().attr('src'), BASE),
      price,
      regularPrice: oldPrice != null && oldPrice > price ? oldPrice : null,
      volumeL: size?.volumeL ?? null,
      packCount: size?.packCount ?? 1,
      abv: parseAbv(title),
      inStock,
      stockEvidence: inStock ? 'reported' : 'unknown',
      channel: 'online',
      updatedAt: null,
      sourceProductId: card.attr('data-pid'),
    })
  })
  const heading = normalizeText($('#middle_blocks h2').first().text())
  const totalMatch = /rasta prekiu:? (\d+)/.exec(heading)
  const total = totalMatch ? Number(totalMatch[1]) : null
  // "Pagal Jūsų paieškos frazę prekių nerasta." with "Rasta prekių: 0" when nothing matches.
  const emptyMarker = total === 0 || normalizeText($('.message.warning').text()).includes('prekiu nerasta')
  return { offers, listings: cards.length, unreadable, missingAvailability, emptyMarker, total }
}

function pageUrl(query: string, offset: number): string {
  const url = getStore('vynomeka').searchUrl!(query)
  return offset > 0 ? `${url}&offset=${offset}` : url
}

/** Shortfall against the declared total that is tolerated as stock changing between page requests. */
const toleratedShortfall = (expected: number) => Math.max(2, Math.ceil(expected * 0.05))

/**
 * Fetches page 1, then the remaining pages (up to the cap) in parallel. Each later page is validated on its
 * own: failed, unrecognised, empty or fully repeated pages keep the other pages' results with a warning,
 * and otherwise the declared total is used to warn about materially incomplete retrieval.
 */
export async function searchVynomeka(
  query: string,
  signal: AbortSignal,
  fetchPage: (url: string, signal: AbortSignal) => Promise<string> = fetchText,
): Promise<SearchPayload> {
  const first = extractVynomeka(await fetchPage(pageUrl(query, 0), signal))
  const total = first.total ?? first.listings
  const cap = VYNOMEKA_MAX_PAGES * VYNOMEKA_PAGE_SIZE
  const pages = Math.min(Math.ceil(total / VYNOMEKA_PAGE_SIZE), VYNOMEKA_MAX_PAGES)
  const offsets = Array.from({ length: Math.max(pages - 1, 0) }, (_, i) => (i + 1) * VYNOMEKA_PAGE_SIZE)
  const results = await Promise.allSettled(offsets.map(async (offset) => extractVynomeka(await fetchPage(pageUrl(query, offset), signal))))

  const seen = new Set<string>()
  const offers: Offer[] = []
  /** Adds a page's offers and returns how many were new product identities. */
  const add = (pageOffers: Offer[]) => {
    let added = 0
    for (const offer of pageOffers) {
      const key = offer.sourceProductId ?? offer.url!
      if (seen.has(key)) continue
      seen.add(key)
      offers.push(offer)
      added++
    }
    return added
  }
  let { unreadable } = first
  const warnings: string[] = []
  add(first.offers)
  if (first.total == null && first.listings >= VYNOMEKA_PAGE_SIZE) {
    warnings.push('result count not shown; further results pages may be missing')
  }
  results.forEach((result, i) => {
    const label = `results page ${i + 2}`
    if (result.status === 'rejected') {
      const reason = result.reason instanceof Error ? result.reason.message : String(result.reason)
      warnings.push(`${label} could not be loaded (${reason})`)
      return
    }
    const page = result.value
    if (page.listings === 0) {
      const recognised = page.total != null || page.emptyMarker
      warnings.push(recognised ? `${label} unexpectedly had no listings` : `${label} was not recognised`)
      return
    }
    if (add(page.offers) === 0 && page.offers.length > 0) {
      warnings.push(`${label} only repeated earlier listings`)
      return
    }
    unreadable += page.unreadable
  })
  const read = offers.length + unreadable
  const expected = Math.min(total, cap)
  if (!warnings.length && first.total != null && expected - read > toleratedShortfall(expected)) {
    warnings.push(`only ${read} of ${expected} expected results were read; some products may be missing`)
  }
  if (total > cap) {
    warnings.push(`only the ${cap} most expensive of ${total} results were read; refine the search`)
  }
  return extractionPayload(
    { offers, listings: read, unreadable, missingAvailability: offers.filter((o) => !o.inStock).length, emptyMarker: first.emptyMarker },
    warnings.length ? warnings.join('; ') : undefined,
    warnings.length > 0,
  )
}

export const vynomeka: SourceAdapter = {
  id: 'vynomeka',
  name: getStore('vynomeka').name,
  search: (query, signal) => searchVynomeka(query, signal),
}
