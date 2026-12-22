import * as cheerio from 'cheerio'
import { normalizeText, parseAbv, parsePrice, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { absoluteUrl, extractionPayload, fetchText, type SourceAdapter } from './http'

const BASE = 'https://drinkas.lt'

/** Stock badge colours seen on Drinkas: green "Yra N vnt.", orange "Liko tik N vnt." (low stock), red "Išparduota". */
const STOCK_BADGES = new Map([
  ['green', true],
  ['orange', true],
  ['red', false],
])

/** Reads the stock badge; null when it is missing, unrecognised or contradictory. */
function badgeStock(classes: string | undefined): boolean | null {
  const states = new Set<boolean>()
  for (const token of (classes ?? '').split(/\s+/)) {
    const state = STOCK_BADGES.get(token)
    if (state != null) states.add(state)
  }
  return states.size === 1 ? [...states][0] : null
}

export function parseDrinkas(html: string): Offer[] {
  return extractDrinkas(html).offers
}

export function extractDrinkas(html: string) {
  const $ = cheerio.load(html)
  const store = getStore('drinkas')
  const offers: Offer[] = []
  const cards = $('.product-thumb')
  let unreadable = 0
  let missingAvailability = 0
  cards.each((_, el) => {
    const card = $(el)
    const link = card.find('h4.name a').first()
    const title = link.text().trim()
    const priceEl = card.find('p.price').first()
    const newPrice = parsePrice(priceEl.find('.price-new').text())
    const oldPrice = parsePrice(priceEl.find('.price-old').text())
    const price = newPrice ?? parsePrice(priceEl.text())
    if (!title || price == null || price <= 0) {
      unreadable++
      return
    }
    const img = card.find('.image img').first()
    const stock = badgeStock(card.find('.stock-status').first().attr('class'))
    if (stock == null) missingAvailability++
    const size = parseSize(title)
    const shelfPriceEstimateEligible = !card
      .find('.promotags img[src]')
      .toArray()
      .some((image) => /(?:^|\/)internetu\.png(?:$|\?)/i.test($(image).attr('src') ?? ''))
    offers.push({
      storeId: 'drinkas',
      storeName: store.name,
      sourceId: 'drinkas',
      title,
      url: absoluteUrl(link.attr('href'), BASE),
      urlKind: 'product',
      imageUrl: img.attr('data-src') ?? img.attr('src') ?? null,
      price,
      regularPrice: oldPrice != null && oldPrice > price ? oldPrice : null,
      volumeL: size?.volumeL ?? null,
      packCount: size?.packCount ?? 1,
      abv: parseAbv(title),
      inStock: stock === true,
      stockEvidence: stock == null ? 'unknown' : 'reported',
      channel: 'online',
      updatedAt: null,
      shelfPriceEstimateEligible,
    })
  })
  // OpenCart: "Neradome prekių, atitinkančių paieškos kriterijus." when nothing matches.
  const emptyMarker = normalizeText($('#content').text()).includes('neradome prekiu')
  return { offers, listings: cards.length, unreadable, missingAvailability, emptyMarker }
}

export const drinkas: SourceAdapter = {
  id: 'drinkas',
  name: getStore('drinkas').name,
  cacheVersion: 2,
  async search(query, signal) {
    return extractionPayload(extractDrinkas(await fetchText(getStore('drinkas').searchUrl!(query), signal)))
  },
}
