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

const eurFormatter = new Intl.NumberFormat('en-IE', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export type PricePerLiter = number | null

export type ItemPplRange = {
  min: number
  max: number
}

export type PurchasePplInput = Pick<Purchase, 'item_id' | 'unit_price_eur' | 'unit_volume_ml'>

export function computePricePerLiter(
  unit_price_eur: string | number,
  unit_volume_ml: number | null
): PricePerLiter {
  const price = Number(unit_price_eur)
  if (!unit_volume_ml || unit_volume_ml <= 0 || isNaN(price) || price < 0) return null
  return (price / unit_volume_ml) * 1000
}

export function formatPricePerLiter(ppl: PricePerLiter): string {
  if (ppl === null) return '—'
  return `€${ppl.toFixed(2)}/L`
}

export function getPricePerLiterColor(ppl: number, range: ItemPplRange): string {
  const spread = Math.max(range.max - range.min, 0.01)
  const normalized = (ppl - range.min) / spread
  if (normalized <= 0.25) return '#16a34a'
  if (normalized <= 0.5) return '#65a30d'
  if (normalized <= 0.75) return '#f59e0b'
  return '#dc2626'
}

export function buildItemPplRanges(rows: PurchasePplInput[]): Record<string, ItemPplRange> {
  const ranges: Record<string, ItemPplRange> = {}

  for (const row of rows) {
    const ppl = computePricePerLiter(row.unit_price_eur, row.unit_volume_ml)
    if (ppl === null) {
      continue
    }

    const existing = ranges[row.item_id]
    if (!existing) {
      ranges[row.item_id] = { min: ppl, max: ppl }
      continue
    }

    ranges[row.item_id] = {
      min: Math.min(existing.min, ppl),
      max: Math.max(existing.max, ppl),
    }
  }

  return ranges
}

export function getPurchasePplColor(
  purchase: PurchasePplInput,
  ranges: Record<string, ItemPplRange>
): string | undefined {
  const ppl = computePricePerLiter(purchase.unit_price_eur, purchase.unit_volume_ml)
  if (ppl === null) {
    return undefined
  }

  const range = ranges[purchase.item_id]
  if (!range) {
    return undefined
  }

  return getPricePerLiterColor(ppl, range)
}

export function formatPrice(price: string | number): string {
  return eurFormatter.format(Number(price))
}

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

export type ProductUrlLink = {
  href: string
  label: string
}

export function getProductUrlLink(url: string | null): ProductUrlLink | null {
  const trimmed = url?.trim()
  if (!trimmed) return null

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }

    const label = parsed.hostname.replace(/^www\./, '')
    if (!label) return null

    return {
      href: parsed.toString(),
      label,
    }
  } catch {
    return null
  }
}

export function getHostname(url: string | null): string | null {
  return getProductUrlLink(url)?.label ?? null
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
