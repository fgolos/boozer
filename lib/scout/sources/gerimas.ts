import { parseAbv, parseSize } from '../normalize'
import { getStore } from '../stores'
import type { Offer } from '../types'
import { absoluteUrl, expectShape, extractionPayload, fetchJson, type SourceAdapter } from './http'

type ShopifySuggest = {
  resources: {
    results: {
      products?: {
        title: string
        url: string
        image?: string | null
        price: string
        compare_at_price_max?: string
        available: boolean
      }[]
    }
  }
}

const BASE = 'https://gerimas.lt'

export function parseGerimas(json: ShopifySuggest): Offer[] {
  return extractGerimas(json).offers
}

export function extractGerimas(json: ShopifySuggest) {
  expectShape(
    typeof json?.resources?.results === 'object' && json.resources.results !== null &&
      (json.resources.results.products === undefined || Array.isArray(json.resources.results.products)),
    'Shopify suggest JSON with resources.results.products',
  )
  const store = getStore('gerimas')
  const products = json.resources.results.products ?? []
  let unreadable = 0
  let missingAvailability = 0
  const offers = products.flatMap((p) => {
    const price = Number(p.price)
    if (!p.title || !Number.isFinite(price) || price <= 0) {
      unreadable++
      return []
    }
    if (typeof p.available !== 'boolean') missingAvailability++
    const compare = Number(p.compare_at_price_max ?? 0)
    const size = parseSize(p.title)
    return [
      {
        storeId: 'gerimas',
        storeName: store.name,
        sourceId: 'gerimas',
        title: p.title,
        url: absoluteUrl(p.url, BASE),
        urlKind: 'product' as const,
        imageUrl: p.image ?? null,
        price,
        regularPrice: compare > price ? compare : null,
        volumeL: size?.volumeL ?? null,
        packCount: size?.packCount ?? 1,
        abv: parseAbv(p.title),
        inStock: p.available === true,
        stockEvidence: typeof p.available === 'boolean' ? ('reported' as const) : ('unknown' as const),
        channel: 'online' as const,
        updatedAt: null,
      },
    ]
  })
  return { offers, listings: products.length, unreadable, missingAvailability }
}

export const gerimas: SourceAdapter = {
  id: 'gerimas',
  name: getStore('gerimas').name,
  async search(query, signal) {
    const url = `${BASE}/search/suggest.json?q=${encodeURIComponent(query)}&resources[type]=product&resources[limit]=10`
    return extractionPayload(extractGerimas(await fetchJson<ShopifySuggest>(url, signal)))
  },
}
