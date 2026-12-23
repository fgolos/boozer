import { formatDate, formatPrice } from '@/lib/types'
import type { Offer } from '@/lib/scout/types'
import { productTokens, statedAbv } from './tokens'

/** The latest actual paid single-bottle price of one catalogue item in one volume. */
export type PurchaseReference = {
  itemId: string
  itemName: string
  category: string
  volumeMl: number
  unitPriceEur: number
  purchasedAt: string
}

// Retailer descriptors that never change identity.
const NEUTRAL_WORDS = new Set(['spirit', 'spiritinis', 'gerimas', 'alkoholinis', 'bottle', 'butelis', 'vol', 'alc'])

// Product-type words in English and Lithuanian, grouped by the type they name. A title may
// use a type word only when the catalogue item's name or category names the same type.
const PRODUCT_TYPES: Record<string, string[]> = {
  aperitif: ['aperitif', 'aperitivo', 'aperityvas'],
  liqueur: ['liqueur', 'liquore', 'likeris', 'likerys'],
  vodka: ['vodka', 'degtine'],
  gin: ['gin', 'dzinas'],
  rum: ['rum', 'romas'],
  whisky: ['whisky', 'whiskey', 'viskis', 'irish', 'scotch'],
  tequila: ['tequila', 'tekila'],
  cognac: ['cognac', 'konjakas'],
  brandy: ['brandy', 'brendis'],
  syrup: ['syrup', 'sirupas'],
  vermouth: ['vermouth', 'vermutas'],
  wine: ['wine', 'vynas'],
}
// Lithuanian retailers sell vermouth as "aperityvas".
const ALSO_SOLD_AS: Record<string, string[]> = { vermouth: ['aperitif'] }
const TYPE_OF_WORD = new Map(Object.entries(PRODUCT_TYPES).flatMap(([type, words]) => words.map((word) => [word, type] as const)))
const ABV_TOLERANCE = 0.5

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

function itemTypes(tokens: string[]): Set<string> {
  const types = new Set(tokens.flatMap((token) => TYPE_OF_WORD.get(token) ?? []))
  for (const type of [...types]) for (const also of ALSO_SOLD_AS[type] ?? []) types.add(also)
  return types
}

/** The title names a word of `type`, or of a type it is also sold as. */
function titleNamesType(titleTypes: Set<string>, type: string): boolean {
  return titleTypes.has(type) || (ALSO_SOLD_AS[type] ?? []).some((also) => titleTypes.has(also))
}

function itemMatchesTitle(itemName: string, category: string, titleTokens: Set<string>): boolean {
  const itemTokens = productTokens(itemName)
  // Type words in the item name ("Gin") may appear in the title in another language ("džinas").
  const nameTokens = itemTokens.filter((token) => !TYPE_OF_WORD.has(token))
  if (nameTokens.length === 0 || !nameTokens.every((token) => titleTokens.has(token))) return false

  // Types in the item name are part of its identity: "Hendrick's Gin Liqueur" is not "Hendrick's Gin".
  // A title naming no type may omit a single one ("Hendrick's" for "Hendrick's Gin"), but never part
  // of a compound identity, and a title that names a type must name all of them.
  const nameTypes = new Set(itemTokens.flatMap((token) => TYPE_OF_WORD.get(token) ?? []))
  const titleTypes = new Set([...titleTokens].flatMap((token) => TYPE_OF_WORD.get(token) ?? []))
  const omitted = [...nameTypes].filter((type) => !titleNamesType(titleTypes, type))
  if (omitted.length > 0 && (titleTypes.size > 0 || nameTypes.size > 1)) return false

  const categoryTokens = productTokens(category)
  const types = itemTypes([...itemTokens, ...categoryTokens])
  // Any other distinguishing word (flavour, age, edition, gift box, another product type…) makes the identity uncertain.
  return [...titleTokens].every((token) => {
    const type = TYPE_OF_WORD.get(token)
    if (type != null) return types.has(type)
    return itemTokens.includes(token) || categoryTokens.includes(token) || NEUTRAL_WORDS.has(token)
  })
}

/** Both sides state an ABV and they differ, e.g. a 37.5% offer for an item named "… 40%". */
function conflictingAbv(offer: Offer, itemName: string): boolean {
  const offerAbv = offer.abv ?? statedAbv(offer.title)
  const itemAbv = statedAbv(itemName)
  return offerAbv != null && itemAbv != null && Math.abs(offerAbv - itemAbv) > ABV_TOLERANCE
}

/**
 * The purchase to compare an offer with, only when exactly one catalogue item matches the
 * offer title without naming another product type or a different stated ABV, and it was
 * bought as a single bottle of the same volume. Otherwise null.
 */
export function matchPurchase(offer: Offer, references: PurchaseReference[]): PurchaseReference | null {
  if (offer.packCount !== 1 || offer.volumeL == null || offer.shelfPriceEstimate) return null
  const titleTokens = new Set(productTokens(offer.title))
  const items = new Map(references.map((reference) => [reference.itemId, reference]))
  const matching = [...items.values()].filter((reference) => itemMatchesTitle(reference.itemName, reference.category, titleTokens))
  if (matching.length !== 1 || conflictingAbv(offer, matching[0].itemName)) return null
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
