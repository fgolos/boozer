import { parseAbv, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { expectShape, extractionPayload, fetchJson, type SourceAdapter } from './http'
import { decode, type WooProduct } from './woocommerce'

const BASE = 'https://prikeshop.lt'

/** Prike's catalog feed carries bottle size and ABV as product attributes rather than in the
 * title (e.g. "Maori Bay Sauvignon Blanc ... wine" has no literal volume or "%"), unlike the
 * other WooCommerce stores where parseSize/parseAbv read the title directly. The "Size"
 * attribute is a plain number of millilitres whenever "Primary measurement" is "LT" (confirmed
 * against live data: 750/375 for standard/half wine bottles); other measurement codes (e.g. a
 * wine carafe sized in "GR"/"PCS") aren't bottle volumes and are left unparsed.
 */
export function parsePrike(products: WooProduct[]): Offer[] {
  return extractPrike(products).offers
}

export function extractPrike(products: WooProduct[]) {
  expectShape(Array.isArray(products), 'a WooCommerce Store API product array')
  const store = getStore('prike')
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
    const attr = (name: RegExp) => p.attributes?.find((a) => name.test(a.name))?.terms[0]?.name
    const sizeMl = Number(attr(/^size$/i))
    const fromAttrs =
      Number.isFinite(sizeMl) && sizeMl > 0 && attr(/primary measurement/i)?.toUpperCase() === 'LT'
        ? { volumeL: sizeMl / 1000, packCount: 1 }
        : null
    const size = parseSize(title) ?? fromAttrs
    const abvAttr = Number(attr(/alcohol\s*%/i)?.replace(',', '.'))
    const abv = parseAbv(title) ?? (Number.isFinite(abvAttr) ? abvAttr : null)
    return [
      {
        storeId: 'prike',
        storeName: store.name,
        sourceId: 'prike',
        title,
        url: p.permalink,
        urlKind: 'product',
        imageUrl: p.images?.[0]?.src ?? null,
        price,
        regularPrice: regular > price ? regular : null,
        volumeL: size?.volumeL ?? null,
        packCount: size?.packCount ?? 1,
        abv,
        inStock: p.is_in_stock === true,
        stockEvidence: typeof p.is_in_stock === 'boolean' ? 'reported' : 'unknown',
        channel: 'online',
        updatedAt: null,
      },
    ]
  })
  return { offers, listings: products.length, unreadable, missingAvailability }
}

export const prike: SourceAdapter = {
  id: 'prike',
  name: 'Prike',
  async search(query, signal) {
    const url = `${BASE}/wp-json/wc/store/v1/products?per_page=30&search=${encodeURIComponent(query)}`
    let warning: string | undefined
    // Sits behind Cloudflare like Bottlery; not yet confirmed whether it blocks cloud/datacenter IPs
    // too, so route it through the same residential proxy defensively (a no-op if unconfigured).
    const products = await fetchJson<WooProduct[]>(url, signal, {
      viaProxy: true,
      onFallback: (err) => {
        warning = `Residential proxy failed (${err.message}); used a direct connection instead.`
      },
    })
    return extractionPayload(extractPrike(products), warning)
  },
}
