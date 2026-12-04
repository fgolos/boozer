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
  manufacturer_url: string | null
  diffords_url: string | null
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

export { computePricePerLiter, formatPricePerLiter, getPricePerLiterColor, buildItemPplRanges, getPurchasePplColor, formatPrice, getProductUrlLink, getHostname, formatDate } from '@/supabase/functions/boozer-mcp/shared/purchase-card-format'
export type { PricePerLiter, ItemPplRange, PurchasePplInput, ProductUrlLink } from '@/supabase/functions/boozer-mcp/shared/purchase-card-format'

export type SpendTotals = {
  day: number
  week: number
  month: number
  year: number
  allTime: number
}

export type SpendPurchase = Pick<Purchase, 'purchased_at' | 'quantity' | 'unit_price_eur'>

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function startOfLocalWeek(date: Date): Date {
  const start = startOfLocalDay(date)
  const day = start.getDay()
  const offset = day === 0 ? 6 : day - 1
  start.setDate(start.getDate() - offset)
  return start
}

function parsePurchaseDate(date: string): Date {
  return new Date(`${date}T00:00:00`)
}

export function calculateSpendTotals(
  purchases: SpendPurchase[],
  now: Date = new Date()
): SpendTotals {
  const startOfDay = startOfLocalDay(now)
  const startOfWeek = startOfLocalWeek(now)
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const startOfYear = new Date(now.getFullYear(), 0, 1)

  const totals: SpendTotals = {
    day: 0,
    week: 0,
    month: 0,
    year: 0,
    allTime: 0,
  }

  for (const purchase of purchases) {
    const purchaseDate = parsePurchaseDate(purchase.purchased_at)
    const quantity = typeof purchase.quantity === 'number' && purchase.quantity > 0 ? purchase.quantity : 1
    const purchaseTotal = Number(purchase.unit_price_eur) * quantity

    if (Number.isNaN(purchaseTotal)) {
      continue
    }

    totals.allTime += purchaseTotal

    if (purchaseDate >= startOfYear) {
      totals.year += purchaseTotal
    }

    if (purchaseDate >= startOfMonth) {
      totals.month += purchaseTotal
    }

    if (purchaseDate >= startOfWeek) {
      totals.week += purchaseTotal
    }

    if (purchaseDate >= startOfDay) {
      totals.day += purchaseTotal
    }
  }

  return totals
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
