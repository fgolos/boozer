import * as cheerio from 'cheerio'
import { parseAbv, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { expectShape, extractionPayload, fetchJson, type SourceAdapter } from './http'

export type WooProduct = {
  name: string
  permalink: string
  images?: { src: string }[]
  prices: { price: string; regular_price: string; currency_minor_unit: number }
  is_in_stock: boolean
  attributes?: { name: string; terms: { name: string }[] }[]
}

export const decode = (s: string) => cheerio.load(`<p>${s}</p>`)('p').text().trim()

export function parseWoo(products: WooProduct[], storeId: string): Offer[] {
  return extractWoo(products, storeId).offers
}

export function extractWoo(products: WooProduct[], storeId: string) {
  expectShape(Array.isArray(products), 'a WooCommerce Store API product array')
  const store = getStore(storeId)
  let unreadable = 0
  let missingAvailability = 0
  const offers = products.flatMap((p): Offer[] => {
    const div = 10 ** (p.prices?.currency_minor_unit ?? 2)
    const price = Number(p.prices?.price) / div
    if (!p.name || !Number.isFinite(price) || price <= 0) {
      unreadable++
      return []
    }
    if (typeof p.is_in_stock !== 'boolean') missingAvailability++
    const regular = Number(p.prices.regular_price) / div
    const title = decode(p.name)
    const volumeAttr = p.attributes?.find((a) => /talpa|t[uū]ris|volume/i.test(a.name))
    const term = volumeAttr?.terms[0]?.name ?? ''
    const attrL = Number(term.replace(',', '.'))
    const size =
      parseSize(title) ??
      parseSize(term) ??
      (Number.isFinite(attrL) && attrL > 0
        ? { volumeL: /ml/i.test(volumeAttr!.name) ? attrL / 1000 : attrL, packCount: 1 }
        : null)
    return [
      {
        storeId,
        storeName: store.name,
        sourceId: storeId,
        title,
        url: p.permalink,
        urlKind: 'product',
        imageUrl: p.images?.[0]?.src ?? null,
        price,
        regularPrice: regular > price ? regular : null,
        volumeL: size?.volumeL ?? null,
        packCount: size?.packCount ?? 1,
        abv: parseAbv(title),
        inStock: p.is_in_stock === true,
        stockEvidence: typeof p.is_in_stock === 'boolean' ? 'reported' : 'unknown',
        channel: 'online',
        updatedAt: null,
      },
    ]
  })
  return { offers, listings: products.length, unreadable, missingAvailability }
}

export function createWooAdapter(storeId: string, baseUrl: string, viaProxy = false): SourceAdapter {
  return {
    id: storeId,
    name: getStore(storeId).name,
    async search(query, signal) {
      const url = `${baseUrl}/wp-json/wc/store/v1/products?per_page=30&search=${encodeURIComponent(query)}`
      let warning: string | undefined
      const products = await fetchJson<WooProduct[]>(url, signal, {
        viaProxy,
        onFallback: (err) => {
          warning = `Residential proxy failed (${err.message}); used a direct connection instead.`
        },
      })
      return extractionPayload(extractWoo(products, storeId), warning)
    },
  }
}

export const anereta = createWooAdapter('anereta', 'https://www.anereta.lt')
// Bottlery's Cloudflare rule blocks cloud/datacenter IPs; route it through a residential proxy (see lib/scout/sources/http.ts).
export const bottlery = createWooAdapter('bottlery', 'https://bottlery.eu', true)
// Wine-focused shop (Wine Maker, Vilnius); titles already carry the bottle size, e.g. "... 0,75l".
export const winemaker = createWooAdapter('winemaker', 'https://winemaker.lt')
