import * as cheerio from 'cheerio'
import { parseAbv, parsePrice, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { absoluteUrl, extractionPayload, fetchText, type SourceAdapter } from './http'

const BASE = 'https://www.rimi.lt'

export function parseRimi(html: string): Offer[] {
  return extractRimi(html).offers
}

export function extractRimi(html: string) {
  const $ = cheerio.load(html)
  const store = getStore('rimi')
  const offers: Offer[] = []
  const cards = $('.js-product-container')
  let unreadable = 0
  cards.each((_, el) => {
    const card = $(el)
    let data: { name?: string; price?: number }
    try {
      data = JSON.parse(card.attr('data-gtm-eec-product') ?? '')
    } catch {
      unreadable++
      return
    }
    const title = data.name ?? card.find('.card__name').text().trim()
    const price = typeof data.price === 'number' ? data.price : null
    if (!title || price == null || price <= 0) {
      unreadable++
      return
    }
    const oldPrice = parsePrice(card.find('.old-price-tag, [class*="old-price"]').first().text())
    const img = card.find('.card__image-wrapper img').first()
    const size = parseSize(title)
    offers.push({
      storeId: 'rimi',
      storeName: store.name,
      sourceId: 'rimi',
      title,
      url: absoluteUrl(card.find('a.card__url').attr('href'), BASE),
      urlKind: 'product',
      imageUrl: img.attr('data-src') ?? img.attr('src') ?? null,
      price,
      regularPrice: oldPrice != null && oldPrice > price ? oldPrice : null,
      volumeL: size?.volumeL ?? null,
      packCount: size?.packCount ?? 1,
      abv: parseAbv(title),
      inStock: !card.hasClass('-disabled'),
      stockEvidence: 'reported',
      channel: 'online',
      updatedAt: null,
    })
  })
  // Rimi renders "Prekė nerasta" in an error-page section when a search has no results.
  return { offers, listings: cards.length, unreadable, emptyMarker: $('.error-page__heading').length > 0 }
}

export const rimi: SourceAdapter = {
  id: 'rimi',
  name: getStore('rimi').name,
  async search(query, signal) {
    return extractionPayload(extractRimi(await fetchText(getStore('rimi').searchUrl!(query), signal)))
  },
}
