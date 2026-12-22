import { parseAbv, parseSize } from '../normalize'
import { getStore, STORES, storeIdFromName } from '../stores'
import type { Offer } from '../types'
import { expectShape, extractionPayload, fetchJson, type SourceAdapter } from './http'

type PricelioItem = {
  product_id?: string | null
  name: string
  image_url: string | null
  pack_size_value: number | null
  pack_size_unit: string | null
  best_price: number | null
  best_source: string | null
  store_chain: string
  old_price: number | null
  actual_price: number | null
  updated_at: string | null
}

const CHAIN_IDS: Record<string, string> = {
  maxima: 'maxima',
  barbora: 'maxima',
  rimi: 'rimi',
  iki: 'iki',
  'promo cash&carry': 'epromo',
}
const UNIT_TO_L: Record<string, number> = { ml: 0.001, cl: 0.01, l: 1 }

/** Chains with dedicated online adapters; keep their separate in-store Pricelio prices. */
const DIRECT_CHAINS = new Set(['rimi'])

export function parsePricelio(items: PricelioItem[], query: string): Offer[] {
  return extractPricelio(items, query).offers
}

export function extractPricelio(items: PricelioItem[], query: string) {
  expectShape(Array.isArray(items), 'a Pricelio search result array')
  let unreadable = 0
  const offers = items.flatMap((item): Offer[] => {
    const price = item.best_price
    if (!item.name || typeof item.store_chain !== 'string' || price == null || price <= 0) {
      unreadable++
      return []
    }
    const chainId = CHAIN_IDS[item.store_chain.toLowerCase()] ?? storeIdFromName(item.store_chain)
    const channel = item.best_source === 'ONLINE' ? 'online' : 'offline'
    if (DIRECT_CHAINS.has(chainId) && channel === 'online') return []
    const store = getStore(chainId, item.store_chain, channel)
    const unit = item.pack_size_unit?.toLowerCase() ?? ''
    const fromApi =
      item.pack_size_value && UNIT_TO_L[unit] ? { volumeL: item.pack_size_value * UNIT_TO_L[unit], packCount: 1 } : null
    const size = parseSize(item.name) ?? fromApi
    const regular = Math.max(item.actual_price ?? 0, item.old_price ?? 0)
    return [
      {
        storeId: chainId,
        storeName: store.name,
        sourceId: 'pricelio',
        title: item.name,
        url: STORES[chainId]?.searchUrl?.(query) ?? null,
        urlKind: 'search',
        imageUrl: item.image_url,
        price,
        regularPrice: regular > price ? regular : null,
        volumeL: size?.volumeL ?? null,
        packCount: size?.packCount ?? 1,
        abv: parseAbv(item.name),
        // Pricelio lists observed chain prices without stock data.
        inStock: true,
        stockEvidence: 'inferred',
        channel,
        updatedAt: item.updated_at,
        ...(item.product_id ? { sourceProductId: item.product_id } : {}),
      },
    ]
  })
  return { offers, listings: items.length, unreadable }
}

export const pricelio: SourceAdapter = {
  id: 'pricelio',
  name: 'Pricelio (Maxima, Iki, …)',
  async search(query, signal) {
    const url = `https://pricelio.app/api/search?q=${encodeURIComponent(query)}`
    let warning: string | undefined
    const items = await fetchJson<PricelioItem[]>(url, signal, {
      viaProxy: true,
      onFallback: (err) => {
        warning = `Residential proxy failed (${err.message}); used a direct connection instead.`
      },
    })
    return extractionPayload(extractPricelio(items, query), warning)
  },
}
