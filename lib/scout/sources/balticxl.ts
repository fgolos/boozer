import * as cheerio from 'cheerio'
import type { Cheerio } from 'cheerio'
import type { AnyNode } from 'domhandler'
import { normalizeText, parseAbv, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { absoluteUrl, extractionPayload, fetchText, type SourceAdapter } from './http'

const BASE = 'https://www.balticxl.lt'

/** Prices render as `30<sup>49</sup> €`, so euros and cents must be read separately. */
function readSupPrice(el: Cheerio<AnyNode>): number | null {
  if (el.length === 0) return null
  const clone = el.clone()
  clone.find('.price-word').remove()
  const cents = clone.find('sup').first().text().trim()
  clone.find('sup').remove()
  const euros = clone.text().replace(/[^\d]/g, '')
  if (!euros) return null
  const value = Number(`${euros}.${cents || '00'}`)
  return Number.isFinite(value) ? value : null
}

export function parseBalticXl(html: string): Offer[] {
  return extractBalticXl(html).offers
}

export function extractBalticXl(html: string) {
  const $ = cheerio.load(html)
  const store = getStore('balticxl')
  const offers: Offer[] = []
  const cards = $('.product-item[data-pid]')
  let unreadable = 0
  let missingAvailability = 0
  cards.each((_, el) => {
    const card = $(el)
    const link = card.find('a.item-title').first()
    const title = (link.attr('title') ?? link.text()).trim()
    const price = readSupPrice(card.find('strong.price').first())
    if (!title || price == null || price <= 0) {
      unreadable++
      return
    }
    const oldPrice = readSupPrice(card.find('[class*="old"]').first())
    const size = parseSize(title)
    // Available cards carry an in-stock icon; without it availability is unknown, not an explicit out-of-stock signal.
    const inStock = card.find('.in-stock-icon').length > 0
    if (!inStock) missingAvailability++
    const onlineOffer: Offer = {
      storeId: 'balticxl',
      storeName: store.name,
      sourceId: 'balticxl',
      title,
      url: absoluteUrl(link.attr('href'), BASE),
      urlKind: 'product',
      imageUrl: card.find('img').first().attr('src') ?? null,
      price,
      regularPrice: oldPrice != null && oldPrice > price ? oldPrice : null,
      volumeL: size?.volumeL ?? null,
      packCount: size?.packCount ?? 1,
      abv: parseAbv(title),
      inStock,
      stockEvidence: inStock ? 'reported' : 'unknown',
      channel: 'online',
      updatedAt: null,
    }
    offers.push(onlineOffer)
  })
  // "Pagal Jūsų paieškos frazę prekių nerasta" is shown in a warning message when nothing matches.
  const emptyMarker = $('.message.warning')
    .toArray()
    .some((el) => normalizeText($(el).text()).includes('nerasta'))
  return { offers, listings: cards.length, unreadable, missingAvailability, emptyMarker }
}

export const balticxl: SourceAdapter = {
  id: 'balticxl',
  name: getStore('balticxl').name,
  cacheVersion: 4,
  async search(query, signal) {
    return extractionPayload(extractBalticXl(await fetchText(getStore('balticxl').searchUrl!(query), signal)))
  },
}
