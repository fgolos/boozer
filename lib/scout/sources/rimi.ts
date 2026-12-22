import * as cheerio from 'cheerio'
import type { Cheerio } from 'cheerio'
import type { AnyNode } from 'domhandler'
import { parseAbv, parsePrice, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { absoluteUrl, extractionPayload, fetchText, type SourceAdapter } from './http'

const BASE = 'https://www.rimi.lt'

/**
 * Orderable cards have an add-to-cart button; sold-out cards show "Šiuo metu prekės nėra" with a
 * similar-products button instead, or carry `-disabled`. Neither or both is unknown.
 */
function cardStock(card: Cheerio<AnyNode>): boolean | null {
  if (card.hasClass('-disabled')) return false
  const orderable = card.find('.js-add-to-cart button:not([disabled])').length > 0
  const soldOut = card.find('.js-open-similar-products').length > 0
  return orderable === soldOut ? null : orderable
}

export function parseRimi(html: string): Offer[] {
  return extractRimi(html).offers
}

export function extractRimi(html: string) {
  const $ = cheerio.load(html)
  const store = getStore('rimi')
  const offers: Offer[] = []
  const cards = $('.js-product-container')
  let unreadable = 0
  let missingAvailability = 0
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
    const stock = cardStock(card)
    if (stock == null) missingAvailability++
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
      inStock: stock === true,
      stockEvidence: stock == null ? 'unknown' : 'reported',
      channel: 'online',
      updatedAt: null,
    })
  })
  // Rimi renders "Prekė nerasta" in an error-page section when a search has no results.
  return { offers, listings: cards.length, unreadable, missingAvailability, emptyMarker: $('.error-page__heading').length > 0 }
}

export const rimi: SourceAdapter = {
  id: 'rimi',
  name: getStore('rimi').name,
  cacheVersion: 2,
  async search(query, signal) {
    return extractionPayload(extractRimi(await fetchText(getStore('rimi').searchUrl!(query), signal)))
  },
}
