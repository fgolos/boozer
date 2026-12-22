import * as cheerio from 'cheerio'
import { normalizeText, parseAbv, parsePrice, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { absoluteUrl, extractionPayload, fetchText, type SourceAdapter } from './http'

const BASE = 'https://drinkas.lt'

export function parseDrinkas(html: string): Offer[] {
  return extractDrinkas(html).offers
}

export function extractDrinkas(html: string) {
  const $ = cheerio.load(html)
  const store = getStore('drinkas')
  const offers: Offer[] = []
  const cards = $('.product-thumb')
  let unreadable = 0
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
    const stockClass = card.find('.stock-status').attr('class')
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
      inStock: !/red|out/.test(stockClass ?? ''),
      stockEvidence: stockClass == null ? 'unknown' : 'reported',
      channel: 'online',
      updatedAt: null,
      shelfPriceEstimateEligible,
    })
  })
  // OpenCart: "Neradome prekių, atitinkančių paieškos kriterijus." when nothing matches.
  const emptyMarker = normalizeText($('#content').text()).includes('neradome prekiu')
  return { offers, listings: cards.length, unreadable, emptyMarker }
}

export const drinkas: SourceAdapter = {
  id: 'drinkas',
  name: getStore('drinkas').name,
  async search(query, signal) {
    return extractionPayload(extractDrinkas(await fetchText(getStore('drinkas').searchUrl!(query), signal)))
  },
}
