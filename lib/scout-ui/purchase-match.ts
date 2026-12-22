import { formatDate, formatPrice } from '@/lib/types'
import type { Offer } from '@/lib/scout/types'
import { productTokens } from './tokens'

/** The latest actual paid single-bottle price of one catalogue item in one volume. */
export type PurchaseReference = {
  itemId: string
  itemName: string
  category: string
  volumeMl: number
  unitPriceEur: number
  purchasedAt: string
}

// Retailer titles add product-type and descriptor words that do not change identity.
const GENERIC_WORDS = new Set([
  'aperitif', 'aperitivo', 'aperityvas', 'liqueur', 'liquore', 'likeris', 'likerys', 'vodka', 'degtine', 'gin',
  'dzinas', 'rum', 'romas', 'whisky', 'whiskey', 'viskis', 'irish', 'scotch', 'tequila', 'tekila', 'cognac',
  'konjakas', 'brandy', 'brendis', 'syrup', 'sirupas', 'vermouth', 'vermutas', 'wine', 'vynas', 'spirit',
  'spiritinis', 'gerimas', 'alkoholinis', 'bottle', 'butelis', 'vol', 'alc',
])

/** Catalogue items worth loading for a query: the query names the item, or the item names the query. */
export function isCandidateItem(query: string, itemName: string): boolean {
  const queryTokens = productTokens(query)
  const itemTokens = productTokens(itemName)
  if (queryTokens.length === 0 || itemTokens.length === 0) return false
  return queryTokens.every((token) => itemTokens.includes(token)) || itemTokens.every((token) => queryTokens.includes(token))
}

type PurchaseRow = { item_id: string; unit_volume_ml: number | null; unit_price_eur: string | number; purchased_at: string }

/** Keeps the newest purchase per item and volume; `rows` must be newest first. */
export function latestReferences(rows: PurchaseRow[], items: { id: string; name: string; category: string }[]): PurchaseReference[] {
  const byId = new Map(items.map((item) => [item.id, item]))
  const seen = new Set<string>()
  const references: PurchaseReference[] = []
  for (const row of rows) {
    const item = byId.get(row.item_id)
    const price = Number(row.unit_price_eur)
    if (!item || row.unit_volume_ml == null || row.unit_volume_ml <= 0 || !Number.isFinite(price) || price <= 0) continue
    const key = `${row.item_id}:${row.unit_volume_ml}`
    if (seen.has(key)) continue
    seen.add(key)
    references.push({
      itemId: item.id,
      itemName: item.name,
      category: item.category,
      volumeMl: row.unit_volume_ml,
      unitPriceEur: price,
      purchasedAt: row.purchased_at,
    })
  }
  return references
}

function itemMatchesTitle(itemName: string, category: string, titleTokens: Set<string>): boolean {
  const itemTokens = productTokens(itemName)
  if (itemTokens.length === 0 || !itemTokens.every((token) => titleTokens.has(token))) return false
  // Any other distinguishing word (flavour, age, edition, gift box…) makes the identity uncertain.
  const allowed = new Set([...itemTokens, ...productTokens(category), ...GENERIC_WORDS])
  return [...titleTokens].every((token) => allowed.has(token))
}

/**
 * The purchase to compare an offer with, only when exactly one catalogue item matches the
 * offer title and it was bought as a single bottle of the same volume. Otherwise null.
 */
export function matchPurchase(offer: Offer, references: PurchaseReference[]): PurchaseReference | null {
  if (offer.packCount !== 1 || offer.volumeL == null || offer.shelfPriceEstimate) return null
  const titleTokens = new Set(productTokens(offer.title))
  const items = new Map(references.map((reference) => [reference.itemId, reference]))
  const matching = [...items.values()].filter((reference) => itemMatchesTitle(reference.itemName, reference.category, titleTokens))
  if (matching.length !== 1) return null
  const volumeMl = offer.volumeL * 1000
  return references.find((reference) =>
    reference.itemId === matching[0].itemId && Math.abs(reference.volumeMl - volumeMl) <= 1) ?? null
}

/** E.g. "9% cheaper than your last purchase (€17.49, 3 Dec 2026)". Compares shelf prices without delivery. */
export function purchaseComparison(offerPrice: number, reference: PurchaseReference): { text: string; tone: 'cheaper' | 'dearer' | 'same' } {
  const paid = `${formatPrice(reference.unitPriceEur)}, ${formatDate(reference.purchasedAt)}`
  const percent = Math.round(((offerPrice - reference.unitPriceEur) / reference.unitPriceEur) * 100)
  if (percent === 0) return { text: `Same as your last purchase (${paid})`, tone: 'same' }
  return percent < 0
    ? { text: `${-percent}% cheaper than your last purchase (${paid})`, tone: 'cheaper' }
    : { text: `${percent}% more than your last purchase (${paid})`, tone: 'dearer' }
}
