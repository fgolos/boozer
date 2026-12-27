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

export type PurchasePplInput = { item_id: string; unit_price_eur: string | number; unit_volume_ml: number | null }

// Keep the existing wire colours as tier identifiers; only the displayed colours change.
export const PRICE_TIERS = [
  { key: 'green', legacyColor: '#16a34a', color: '#15803d', label: 'Lowest quarter' },
  { key: 'lime', legacyColor: '#65a30d', color: '#4d7c0f', label: 'Second quarter' },
  { key: 'amber', legacyColor: '#f59e0b', color: '#b45309', label: 'Third quarter' },
  { key: 'red', legacyColor: '#dc2626', color: '#b91c1c', label: 'Highest quarter' },
] as const

export type PriceTier = typeof PRICE_TIERS[number]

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

export function getPriceTier(ppl: number, range: ItemPplRange): PriceTier {
  const spread = Math.max(range.max - range.min, 0.01)
  const normalized = (ppl - range.min) / spread
  if (normalized <= 0.25) return PRICE_TIERS[0]
  if (normalized <= 0.5) return PRICE_TIERS[1]
  if (normalized <= 0.75) return PRICE_TIERS[2]
  return PRICE_TIERS[3]
}

export function getPricePerLiterColor(ppl: number, range: ItemPplRange): string {
  return getPriceTier(ppl, range).legacyColor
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

