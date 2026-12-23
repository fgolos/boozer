import { ESTIMATED_DELIVERY_FEE, pickupIn, shippingFor, type Fulfilment } from './fulfilment'
import type { MatchResult, ParsedQuery } from './match'
import { matchOffer, parseQuery } from './match'
import { normalizeText } from './normalize'
import { getStore, STORES } from './stores'
import type { Offer, PickupLocation } from './types'

export type SortMode = 'perL' | 'total'

const FULL_SIZE_L = 0.5

export type RankOptions = {
  includeShipping: boolean
  /** Bottle sizes to keep (litres); empty means any size. */
  sizeFilter: number[]
  sort: SortMode
  /** Where the user lives; a store's free/cheapest pickup there is always preferred over courier delivery. */
  city: string | null
}

export const DEFAULT_CITY = 'Vilnius'

export const DEFAULT_RANK_OPTIONS: RankOptions = {
  includeShipping: false,
  sizeFilter: [],
  sort: 'perL',
  city: DEFAULT_CITY,
}

export type RankedOffer = Offer & {
  key: string
  match: MatchResult
  totalL: number | null
  shelfPerL: number | null
  /** How the price is obtained in the ranking: courier, click & collect in the user's city, or a shelf price. */
  fulfilment: Fulfilment
  shipping: number
  /** True when the store's delivery fee is unknown and `shipping` is a typical-fee estimate. */
  shippingEstimated: boolean
  /** Courier cost, kept even when pickup wins so the card can show the alternative. */
  deliveryCost: number
  /** Pickup point in the user's city, if the store has one. */
  pickupHere: PickupLocation | null
  /** Cities with pickup when none is in the user's city (e.g. "Kaunas"). */
  pickupElsewhere: string[]
  effectiveTotal: number
  effectivePerL: number | null
  discountPct: number | null
  freeShippingFrom: number | null
  belowMinOrder: number | null
}

export type RankedResults = {
  exact: RankedOffer[]
  bestValue: RankedOffer | null
  lowestTotal: RankedOffer | null
  sizes: number[]
  perLRange: { min: number; max: number } | null
}

export function enrichOffer(offer: Offer, match: MatchResult, opts: RankOptions = DEFAULT_RANK_OPTIONS): RankedOffer {
  const totalL = offer.volumeL != null ? offer.volumeL * offer.packCount : null
  const policy = getStore(offer.storeId).shipping
  const online = offer.channel === 'online'
  const knownShipping = shippingFor(offer)
  // Unknown fees get a typical LT delivery price so they don't win by pretending to be free.
  const deliveryCost = knownShipping ?? ESTIMATED_DELIVERY_FEE
  const pickupHere = online ? pickupIn(offer.storeId, opts.city) : null
  const pickupElsewhere =
    online && !pickupHere && policy.pickup ? policy.pickup.locations.map((l) => l.city) : []
  const usePickup = pickupHere != null && policy.pickup!.fee <= deliveryCost

  const fulfilment: Fulfilment = !online ? 'store' : usePickup ? 'pickup' : 'delivery'
  const shipping = fulfilment === 'pickup' ? policy.pickup!.fee : deliveryCost
  const minOrder = fulfilment === 'pickup' ? policy.pickup!.minOrder : policy.minOrder
  const effectiveTotal = offer.price + shipping
  const discountPct =
    offer.regularPrice != null && offer.regularPrice > offer.price
      ? Math.round((1 - offer.price / offer.regularPrice) * 100)
      : null
  return {
    ...offer,
    key: `${offer.sourceId}:${offer.storeId}:${offer.url ?? ''}:${offer.title}:${offer.volumeL}:${offer.price}`,
    match,
    totalL,
    shelfPerL: totalL ? offer.price / totalL : null,
    fulfilment,
    shipping,
    shippingEstimated: fulfilment === 'delivery' && knownShipping == null,
    deliveryCost,
    pickupHere,
    pickupElsewhere,
    effectiveTotal,
    effectivePerL: totalL ? effectiveTotal / totalL : null,
    discountPct,
    freeShippingFrom:
      fulfilment === 'delivery' && policy.freeOver != null && offer.price < policy.freeOver
        ? policy.freeOver
        : null,
    belowMinOrder: online && minOrder != null && offer.price < minOrder ? minOrder : null,
  }
}

export function sortValue(o: RankedOffer, opts: RankOptions): number | null {
  if (opts.sort === 'total') return opts.includeShipping ? o.effectiveTotal : o.price
  return opts.includeShipping ? o.effectivePerL : o.shelfPerL
}

export function compareOffers(a: RankedOffer, b: RankedOffer, opts: RankOptions): number {
  const va = sortValue(a, opts)
  const vb = sortValue(b, opts)
  if (va == null && vb == null) {
    const priceDifference = a.price - b.price
    if (priceDifference !== 0) return priceDifference
  } else {
    if (va == null) return 1
    if (vb == null) return -1
    const difference = va - vb
    if (difference !== 0) return difference
  }
  if (a.inStock !== b.inStock) return a.inStock ? -1 : 1
  if (a.channel !== b.channel) return a.channel === 'offline' ? -1 : 1
  return 0
}

export type PurchaseOptionCard = { offer: RankedOffer; onlineOption?: RankedOffer }

const sameVolume = (a: number, b: number) => Math.abs(a - b) < 0.001

/** Whether a bottle of `volumeL` passes a size filter (litres per unit; empty means any size, multipacks included). */
export const inSizes = (volumeL: number | null, sizes: number[]) =>
  sizes.length === 0 || (volumeL != null && sizes.some((size) => sameVolume(size, volumeL)))

/**
 * Ranked purchase-option cards for `offers` as the Scout results view shows them: ranked across all sizes,
 * same-priced shelf and online listings combined, then narrowed to `sizes`.
 */
export function purchaseOptionCards(offers: Offer[], query: ParsedQuery, opts: RankOptions, sizes: number[]) {
  const ranked = rankOffers(offers, query, { ...opts, sizeFilter: [] })
  return { ranked, cards: combinePurchaseOptionCards(ranked.exact).filter(({ offer }) => inSizes(offer.volumeL, sizes)) }
}

export function combinePurchaseOptionCards(offers: RankedOffer[]): PurchaseOptionCard[] {
  const consumed = new Set<RankedOffer>()
  const cards: { offer: RankedOffer; onlineOption?: RankedOffer }[] = []
  for (const offer of offers) {
    if (consumed.has(offer)) continue
    const shelf = offer.channel === 'offline'
      ? offer
      : offers.find((other) =>
        !consumed.has(other) && other.channel === 'offline' && samePricedListing(other, offer),
      )
    const online = offer.channel === 'online'
      ? offer
      : offers.find((other) => !consumed.has(other) && other.channel === 'online' && samePricedListing(offer, other))
    if (shelf && online && samePricedListing(shelf, online)) {
      consumed.add(shelf)
      consumed.add(online)
      cards.push({ offer: shelf, onlineOption: online })
    } else {
      consumed.add(offer)
      cards.push({ offer })
    }
  }
  return cards
}

function samePricedListing(shelf: RankedOffer, online: RankedOffer): boolean {
  return shelf.channel === 'offline' && online.channel === 'online' &&
    shelf.price === online.price && shelf.inStock === online.inStock &&
    sameOfferProduct(shelf, online)
}

/** Drop offers that are the same product at the same store reported by two sources. */
export function dedupeOffers(offers: Offer[]): Offer[] {
  const seen = new Map<string, Offer[]>()
  for (const o of offers) {
    // Title must match too — otherwise two different products that happen to share a store,
    // channel, size, and price (e.g. two wines both priced €16.95) get wrongly collapsed into one.
    const key = `${o.storeId}|${o.channel}|${o.volumeL}|${o.packCount}|${o.price}|${o.shelfPriceEstimate ?? false}|${normalizeText(o.title)}`
    const matches = seen.get(key) ?? []
    if (matches.some((other) => !other.ean || !o.ean || other.ean === o.ean)) continue
    matches.push(o)
    seen.set(key, matches)
  }
  return [...seen.values()].flat()
}

export function sameOfferProduct(left: Offer, right: Offer): boolean {
  if (
    left.storeId !== right.storeId ||
    left.volumeL !== right.volumeL ||
    left.packCount !== right.packCount
  ) {
    return false
  }
  if (left.ean && right.ean) return left.ean === right.ean
  const leftTokens = new Set(parseQuery(left.title).tokens)
  const rightTokens = new Set(parseQuery(right.title).tokens)
  return leftTokens.size === rightTokens.size && [...leftTokens].every((token) => rightTokens.has(token))
}

function withShelfPriceEstimates(offers: Offer[]): Offer[] {
  const actualShelfOffers = offers.filter(
    (offer) =>
      offer.channel === 'offline' &&
      !offer.shelfPriceEstimate &&
      offer.inStock &&
      offer.price > 0 &&
      Number.isFinite(offer.price),
  )
  const retained = offers.filter(
    (offer) =>
      !offer.shelfPriceEstimate ||
      !actualShelfOffers.some((shelfOffer) => sameOfferProduct(offer, shelfOffer)),
  )
  const onlineOffers = retained.filter(
    (offer) =>
      offer.channel === 'online' &&
      offer.inStock &&
      offer.price > 0 &&
      Number.isFinite(offer.price) &&
      offer.shelfPriceEstimateEligible !== false &&
      STORES[offer.storeId]?.channels.includes('offline'),
  )
  const estimates = onlineOffers.flatMap((offer) => {
    if (
      actualShelfOffers.some((shelfOffer) => sameOfferProduct(offer, shelfOffer)) ||
      retained.some((other) => other.shelfPriceEstimate && sameOfferProduct(offer, other))
    ) {
      return []
    }
    return [{ ...offer, channel: 'offline' as const, originalChannel: offer.channel, shelfPriceEstimate: true, stockEvidence: 'inferred' as const }]
  })
  return [...retained, ...estimates]
}

export function rankOffers(offers: Offer[], query: ParsedQuery, opts: RankOptions): RankedResults {
  const enriched: RankedOffer[] = []
  const keyCounts = new Map<string, number>()
  for (const offer of dedupeOffers(withShelfPriceEstimates(offers.filter((o) => matchOffer(query, o.title) != null)))) {
    const match = matchOffer(query, offer.title)
    if (!match) continue
    const ranked = enrichOffer(offer, match, opts)
    // Aggregator rows can share a search-page URL, so make keys unique.
    const n = keyCounts.get(ranked.key) ?? 0
    keyCounts.set(ranked.key, n + 1)
    if (n > 0) ranked.key = `${ranked.key}#${n}`
    enriched.push(ranked)
  }

  const filtered = enriched.filter((o) => {
    if (opts.sizeFilter.length === 0) return true
    const v = o.volumeL
    return v != null && opts.sizeFilter.some((s) => Math.abs(v - s) < 0.001)
  })
  const cmp = (a: RankedOffer, b: RankedOffer) => compareOffers(a, b, opts)
  const exact = filtered.sort(cmp)

  const buyable = exact.filter((o) => o.inStock)
  const perLValues = buyable.map((o) => sortPerL(o, opts)).filter((v): v is number => v != null)
  // Prefer full-size bottles so a 50 ml mini doesn't win "cheapest bottle".
  const fullSize = buyable.filter((o) => o.volumeL != null && o.volumeL >= FULL_SIZE_L)
  const lowestTotal =
    [...(fullSize.length ? fullSize : buyable)].sort((a, b) =>
      compareOffers(a, b, { ...opts, sort: 'total' }),
    )[0] ?? null

  const sizes = [
    ...new Set(
      enriched.map((o) => o.volumeL).filter((volume): volume is number => volume != null),
    ),
  ].sort((a, b) => a - b)

  return {
    exact,
    bestValue: bestByPerL(buyable, opts),
    lowestTotal,
    sizes,
    perLRange: perLValues.length
      ? { min: Math.min(...perLValues), max: Math.max(...perLValues) }
      : null,
  }
}

/**
 * Ranks offers for a raw search query as the Scout results view does. A size typed in the query
 * does not restrict results; only an explicit `sizeFilter` does.
 */
export function rankForQuery(query: string, offers: Offer[], options: Partial<RankOptions> = {}): RankedResults {
  return rankOffers(offers, parseQuery(query || ' '), { ...DEFAULT_RANK_OPTIONS, ...options })
}

const sortPerL = (o: RankedOffer, opts: RankOptions) => (opts.includeShipping ? o.effectivePerL : o.shelfPerL)

function bestByPerL(offers: RankedOffer[], opts: RankOptions): RankedOffer | null {
  return (
    [...offers]
      .filter((o) => sortPerL(o, opts) != null)
      .sort((a, b) => compareOffers(a, b, { ...opts, sort: 'perL' }))[0] ?? null
  )
}

export function formatEur(n: number | null | undefined): string {
  if (n == null) return '—'
  return `€${n.toFixed(2)}`
}

/** 0 = cheapest (green) … 1 = most expensive (red). */
export function priceHeat(value: number | null, range: { min: number; max: number } | null): number | null {
  if (value == null || !range) return null
  if (range.max - range.min < 0.005) return 0
  return Math.min(1, Math.max(0, (value - range.min) / (range.max - range.min)))
}

export function heatColor(t: number | null): string {
  if (t == null) return '#9ca3af'
  const hue = Math.round(140 - 140 * t)
  return `hsl(${hue} 70% 38%)`
}
