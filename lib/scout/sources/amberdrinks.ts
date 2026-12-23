import * as cheerio from 'cheerio'
import { parseAbv, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { absoluteUrl, ExternalRedirectError, extractionPayload, fetchText, type SourceAdapter } from './http'

const BASE = 'https://www.amberdrinks.lt'
const HOSTS = ['www.amberdrinks.lt', 'amberdrinks.lt']

export function parseAmberdrinks(html: string): Offer[] {
  return extractAmberdrinks(html).offers
}

export function extractAmberdrinks(html: string) {
  const $ = cheerio.load(html)
  const store = getStore('amberdrinks')
  const offers: Offer[] = []
  const cards = $('li.product-item')
  let unreadable = 0
  cards.each((_, el) => {
    const card = $(el)
    const link = card.find('a.product-item-link').first()
    const title = link.text().trim()
    const priceAttr = card.find('[data-price-type="finalPrice"]').first().attr('data-price-amount')
    const price = priceAttr ? Number(priceAttr) : null
    // Bundles/kits only show a "Starting at" minimal price; they were always skipped intentionally.
    if (title && priceAttr == null && card.find('.minimal-price').length > 0) return
    if (!title || price == null || !Number.isFinite(price) || price <= 0) {
      unreadable++
      return
    }
    const oldAttr = card.find('[data-price-type="oldPrice"]').first().attr('data-price-amount')
    const oldPrice = oldAttr ? Number(oldAttr) : null
    // "38%, 0.7 L" — ABV and volume are listed together, separately from the title.
    const attrsText = card.find('.product-additional-attributes').first().text().trim()
    const size = parseSize(attrsText) ?? parseSize(title)
    const img = card.find('img.product-image-photo').first()
    offers.push({
      storeId: 'amberdrinks',
      storeName: store.name,
      sourceId: 'amberdrinks',
      title,
      url: absoluteUrl(link.attr('href'), BASE),
      urlKind: 'product',
      imageUrl: img.attr('data-src') ?? img.attr('src') ?? null,
      price,
      regularPrice: oldPrice != null && oldPrice > price ? oldPrice : null,
      volumeL: size?.volumeL ?? null,
      packCount: size?.packCount ?? 1,
      abv: parseAbv(attrsText) ?? parseAbv(title),
      // No reliable out-of-stock marker was found on the listing page; assume in stock.
      inStock: true,
      stockEvidence: 'inferred',
      channel: 'offline',
      updatedAt: null,
    })
  })
  // Magento renders a localised "no results" notice ("Rezultatų nėra.") for a genuinely empty search.
  const emptyMarker = $('.message.notice, .message.info').length > 0
  return { offers, listings: cards.length, unreadable, emptyMarker }
}

export const amberdrinks: SourceAdapter = {
  id: 'amberdrinks',
  name: getStore('amberdrinks').name,
  cacheVersion: 2,
  async search(query, signal) {
    let html: string
    try {
      html = await fetchText(getStore('amberdrinks').searchUrl!(query), signal, undefined, {
        userAgent: 'price-check/1.0',
        redirectHosts: HOSTS,
      })
    } catch (err) {
      // Merchant-configured search redirects can point at unrelated sites (e.g. "jameson" -> bennet.lt),
      // which say nothing about Amber's catalogue: report unchecked coverage instead of a failure or "no results".
      if (err instanceof ExternalRedirectError) {
        return {
          offers: [],
          warning: `Search redirected off-site to ${err.destination}; Amber Drinks results for this query were not checked`,
          incomplete: true,
        }
      }
      throw err
    }
    return extractionPayload(extractAmberdrinks(html))
  },
}
