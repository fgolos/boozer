import { formatEur, type RankedOffer } from '@/lib/scout/scoring'
import { getStore } from '@/lib/scout/stores'
import type { Offer, PickupLocation } from '@/lib/scout/types'

export type Tone = 'gray' | 'green' | 'amber' | 'red' | 'indigo'

/**
 * Stock wording never claims availability at a particular branch: retailers report chain-wide
 * or online stock, and inferred or unknown evidence is labelled as such.
 */
export function stockLabel(offer: Offer): { text: string; tone: Tone } {
  if (offer.stockEvidence === 'unknown' || offer.shelfPriceEstimate) return { text: 'Stock unknown', tone: 'gray' }
  if (!offer.inStock) return { text: 'Out of stock', tone: 'red' }
  if (offer.stockEvidence === 'inferred') return { text: 'Stock not confirmed', tone: 'gray' }
  return { text: offer.channel === 'online' ? 'In stock online' : 'In stock (retailer)', tone: 'green' }
}

export function pickupPlace(location: PickupLocation): string {
  if (location.address) return `${location.city}, ${location.address}`
  if (location.count && location.count > 1) return `${location.count} points in ${location.city}`
  return location.city
}

const feeText = (fee: number) => (fee === 0 ? 'free' : formatEur(fee))

/** How this price is obtained in the selected city, from the shared fulfilment rules. */
export function fulfilmentLabel(offer: RankedOffer, includeShipping = false): string {
  if (offer.fulfilment === 'store') return 'In store'
  if (offer.fulfilment === 'pickup') {
    const fee = getStore(offer.storeId).shipping.pickup?.fee ?? 0
    const place = offer.pickupHere ? ` · ${pickupPlace(offer.pickupHere)}` : ''
    return `${feeText(fee)} pickup${includeShipping && fee > 0 ? ' included' : ''}${place}`
  }
  if (offer.shipping === 0) return 'Free delivery'
  const fee = `${offer.shippingEstimated ? '~' : ''}${formatEur(offer.shipping)}`
  return `${includeShipping ? `${fee} delivery included` : `+ ${fee} delivery`}${offer.shippingEstimated ? ' (est.)' : ''}`
}

/**
 * The card's prices as ranking compares them: with fees included, the delivery or pickup fee is part
 * of both the total and €/L, and the product price stays visible beside them.
 */
export function cardPrices(offer: RankedOffer, includeShipping: boolean) {
  const withFee = includeShipping && offer.shipping > 0
  const unit = offer.packCount > 1 ? 'pack' : 'bottle'
  return {
    total: withFee ? offer.effectiveTotal : offer.price,
    perL: includeShipping ? offer.effectivePerL : offer.shelfPerL,
    unit,
    feeLabel: !withFee ? null
      : offer.fulfilment === 'pickup' ? 'incl. pickup'
        : offer.shippingEstimated ? 'incl. est. delivery' : 'incl. delivery',
    productPrice: withFee ? `${formatEur(offer.price)} per ${unit}` : null,
  }
}

/** Secondary delivery terms worth knowing before tapping through. */
export function fulfilmentNotes(offer: RankedOffer): string[] {
  const pickupFee = getStore(offer.storeId).shipping.pickup?.fee ?? 0
  return [
    offer.fulfilment === 'pickup' && offer.deliveryCost > 0 ? `or + ${formatEur(offer.deliveryCost)} delivery` : null,
    offer.pickupElsewhere.length > 0 ? `${feeText(pickupFee)} pickup only in ${offer.pickupElsewhere.join(', ')}` : null,
    offer.freeShippingFrom != null && offer.shipping > 0 ? `free delivery from ${formatEur(offer.freeShippingFrom)}` : null,
    offer.belowMinOrder != null ? `min. order ${formatEur(offer.belowMinOrder)}` : null,
  ].filter((note): note is string => note != null)
}

export function destination(offer: Offer): { href: string; kind: 'product' | 'search' | 'website' } | null {
  if (offer.url) return { href: offer.url, kind: offer.urlKind ?? (offer.sourceId === 'pricelio' ? 'search' : 'product') }
  const homepage = getStore(offer.storeId).homepage
  return homepage ? { href: homepage, kind: 'website' } : null
}

const LINK_TEXT = { product: 'View product', search: 'Search results', website: 'Store website' } as const

/** A short visible label; the accessible name also says which store opens in a new tab. */
export function linkLabels(kind: keyof typeof LINK_TEXT, storeName: string): { text: string; ariaLabel: string } {
  const text = LINK_TEXT[kind]
  return { text, ariaLabel: `${text} at ${storeName} (opens in a new tab)` }
}

/** The source and age of an offer, leaving out a source that only repeats the seller. */
export function sourceLine(sourceId: Offer['sourceId'], sourceName: string, storeName: string, age: string | null): string | null {
  const name = sourceId === 'pricelio' ? 'Pricelio' : sourceName.trim()
  const redundant = name.toLocaleLowerCase() === storeName.trim().toLocaleLowerCase()
  return [redundant ? null : name, age].filter(Boolean).join(' · ') || null
}

export function timeAgo(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return null
  const minutes = Math.round((now - time) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} h ago`
  return `${Math.round(hours / 24)} days ago`
}

/**
 * Keeps already shown offers in place while more sources arrive after the user started reading.
 * New offers are counted, not inserted, until the user asks to re-sort.
 */
export function stableOrder<T extends { key: string }>(ranked: T[], frozenKeys: string[] | null): { items: T[]; pending: number } {
  if (!frozenKeys) return { items: ranked, pending: 0 }
  const byKey = new Map(ranked.map((item) => [item.key, item]))
  const frozen = new Set(frozenKeys)
  return {
    items: frozenKeys.flatMap((key) => byKey.get(key) ?? []),
    pending: ranked.filter((item) => !frozen.has(item.key)).length,
  }
}
