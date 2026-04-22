export type Store = {
  id: string
  user_id: string
  name: string
  geo_lat: number | null
  geo_lng: number | null
  created_at: string
  updated_at: string
}

export type Item = {
  id: string
  user_id: string
  name: string
  category: string
  created_at: string
  updated_at: string
}

export type Purchase = {
  id: string
  user_id: string
  store_id: string
  legacy_name: string | null
  purchased_at: string
  quantity: number
  unit_volume_ml: number | null
  unit_price_eur: string
  fx_currency: string | null
  fx_unit_price: string | null
  product_url: string | null
  notes: string | null
  photo_urls: string[] | null
  item_id: string
  created_at: string
  updated_at: string
  store?: Store
  item?: Item
}

export type WishlistEntry = {
  id: string
  user_id: string
  text: string
  notes: string | null
  created_at: string
  updated_at: string
}

export type ActionResult<T = void> =
  | { success: true; data: T }
  | { success: false; error: string }

export type PricePerLiter = number | null

export function computePricePerLiter(
  unit_price_eur: string | number,
  unit_volume_ml: number | null
): PricePerLiter {
  const price = Number(unit_price_eur)
  if (!unit_volume_ml || unit_volume_ml <= 0 || isNaN(price)) return null
  return (price / unit_volume_ml) * 1000
}

export function formatPricePerLiter(ppl: PricePerLiter): string {
  if (ppl === null) return '—'
  return `€${ppl.toFixed(2)}/L`
}

export function formatPrice(price: string | number): string {
  return `€${Number(price).toFixed(2)}`
}

export function getHostname(url: string | null): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

export function formatDate(date: string): string {
  return new Date(date + 'T00:00:00').toLocaleDateString('en-IE', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

/**
 * Get the display name for a purchase
 * Prefers item.name over legacy_name for UI display
 */
export function getPurchaseDisplayName(purchase: Purchase): string {
  if (purchase.item) {
    return purchase.item.name
  }
  // Fallback if item not populated (shouldn't happen post-backfill)
  return purchase.legacy_name || '(unnamed)'
}

/** Sort by purchased_at descending, with created_at as a same-day tiebreaker. */
export function comparePurchasesByRecency(a: Purchase, b: Purchase): number {
  if (a.purchased_at !== b.purchased_at) {
    return b.purchased_at.localeCompare(a.purchased_at)
  }
  return b.created_at.localeCompare(a.created_at)
}
