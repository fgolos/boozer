import { parseAbv, parseSize } from '../normalize'
import { getStore, STORES, storeIdFromName } from '../stores'
import type { Offer } from '../types'
import { expectShape, extractionPayload, fetchJson, SourceError, type SourceAdapter } from './http'

type PricelioItem = {
  product_id?: string | null
  name: string
  image_url: string | null
  pack_size_value: number | null
  pack_size_unit: string | null
  best_price: number | null
  best_source: string | null
  /** Price-per-unit label such as "€/L", "€/kg", "kr/L" or "zł/kg"; often null. */
  unitLabel?: string | null
  store_chain: string
  old_price: number | null
  actual_price: number | null
  updated_at: string | null
}

/**
 * Chain names observed in Pricelio's Lithuanian catalogue that never appeared, unsuffixed, in any other
 * market we sampled (LV, EE, PL, GR, SE). They attest a response as a whole; they are not a definitive
 * list of Lithuanian retailers and not an allowlist, so other chains in an attested response are kept.
 * Lidl is deliberately absent because Pricelio lists it in several markets.
 */
const LT_MARKET_INDICATORS = new Set([
  'maxima',
  'barbora',
  'rimi',
  'iki',
  'aibė',
  'eurovaistinė',
  'camelia',
  'gintarinė vaistinė',
  'intermarket',
  'šilas',
  'express market',
  'čia market',
  'promo cash&carry',
  'norfa',
])
/** Pricelio suffixes chains in other Baltic markets, e.g. "Maxima LV" or "Rimi EE". */
const FOREIGN_CHAIN_SUFFIX = /\s(lv|ee)$/
const normalizeChain = (chain: string) => chain.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')
/** The currency part of a unit label ("kr/L" -> "kr"); empty when absent. */
const unitCurrency = (label: unknown) => (typeof label === 'string' ? (label.split('/')[0] ?? '').trim() : '')

/** Bounded, sanitized list of distinct values for diagnostics; never includes prices or raw bodies. */
function sample(values: string[], max: number): string {
  const unique = [...new Set(values.map((v) => v.replace(/[^\p{L}\p{N} &'.-]/gu, '').trim().slice(0, 30)).filter(Boolean))]
  const extra = unique.length > max ? `, +${unique.length - max} more` : ''
  return unique.slice(0, max).join(', ') + extra
}

/**
 * Pricelio picks its catalogue from the caller's IP unless told otherwise, and the shared proxy exits in
 * Sweden. Even with `country=LT` requested, reject any non-empty response that is not demonstrably
 * Lithuanian, so foreign offers never appear (or get cached) as Lithuanian shopping results.
 */
function assertLithuanianMarket(items: PricelioItem[]): void {
  if (items.length === 0) return
  const chains = items.map((item) => (typeof item.store_chain === 'string' ? item.store_chain : '')).filter(Boolean)
  const foreignCurrencies = items.map((item) => unitCurrency(item.unitLabel)).filter((c) => c && c !== '€')
  const suffixedChains = chains.filter((chain) => FOREIGN_CHAIN_SUFFIX.test(normalizeChain(chain)))
  if (foreignCurrencies.length > 0 || suffixedChains.length > 0) {
    const evidence = [
      foreignCurrencies.length ? `currency: ${sample(foreignCurrencies, 3)}` : '',
      `chains: ${sample(suffixedChains.length ? suffixedChains : chains, 5)}`,
    ].filter(Boolean)
    throw new SourceError('access', `Pricelio returned a non-Lithuanian catalogue (${evidence.join('; ')})`)
  }
  if (!chains.some((chain) => LT_MARKET_INDICATORS.has(normalizeChain(chain)))) {
    throw new SourceError(
      'access',
      `Pricelio catalogue could not be verified as Lithuanian (no known Lithuanian chain among: ${sample(chains, 5) || 'none'})`,
    )
  }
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
  assertLithuanianMarket(items)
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
  // v2: explicit Lithuanian market; drops entries cached from whatever market the caller's IP selected.
  cacheVersion: 2,
  async search(query, signal) {
    // Without `country`, Pricelio selects the market from the caller's IP (the shared proxy exits in Sweden).
    const url = `https://pricelio.app/api/search?q=${encodeURIComponent(query)}&country=LT`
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
