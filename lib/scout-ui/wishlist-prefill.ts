import type { WishlistEntry } from '@/lib/types'
import type { Offer } from '@/lib/scout/types'
import { storeSearchTerm } from '@/lib/scout/match'
import { productTokens } from './tokens'

const SIZE_OR_ABV = /(\d+\s*[x×*]\s*)?\d+(?:[.,]\d+)?\s*(ml|cl|dl|ltr|litr|l|%)(?![a-ząčęėįšųūž])(\s*(vol|alc)\.?)?(\s*[x×*]\s*\d+)?/gi

const decimal = (value: number, digits: number) => value.toFixed(digits).replace(/\.?0+$/, '').replace('.', ',')

/** Wishlist convention: "17,49 €". */
export const notePrice = (value: number) => `${value.toFixed(2).replace('.', ',')} €`

/** Wishlist convention: "0,7 l" or "6 × 0,33 l". */
export function noteVolume(volumeL: number | null, packCount: number): string | null {
  if (volumeL == null) return packCount > 1 ? `${packCount}-pack` : null
  const size = `${decimal(volumeL, 3)} l`
  return packCount > 1 ? `${packCount} × ${size}` : size
}

/** Retailer titles repeat the size and ABV; the note shows them as separate fields. */
export function cleanTitle(title: string): string {
  return title.replace(SIZE_OR_ABV, ' ').replace(/\s+/g, ' ').replace(/^[\s,.;:·-]+|[\s,.;:·-]+$/g, '').trim()
}

export const wishTextFromQuery = (query: string) => storeSearchTerm(query)

function sameTokens(a: string, b: string) {
  const left = productTokens(a)
  const right = productTokens(b)
  return left.length === right.length && left.every((token) => right.includes(token))
}

const directUrl = (offer: Offer) => (offer.url && (offer.urlKind ?? 'product') === 'product' ? offer.url : null)

function stockNote(offer: Offer): string | null {
  if (offer.shelfPriceEstimate) return 'in-store price estimated from the online listing'
  if (offer.stockEvidence === 'unknown') return 'stock unknown'
  if (!offer.inStock) return 'out of stock'
  if (offer.stockEvidence === 'inferred') return 'stock not confirmed'
  return null
}

const VILNIUS_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vilnius', year: 'numeric', month: '2-digit', day: '2-digit' })

/** "2026-01-02" for 2026-01-01T22:30:00Z: the Vilnius calendar date of an instant. */
export const vilniusDate = (instant: string | Date) => VILNIUS_DATE.format(new Date(instant))

/**
 * Provenance lines for a Wishlist note: a single-unit offer summary first (price, product,
 * size, ABV, retailer, link), conditions below, and last the date Scout fetched the offer
 * (`observedAt`, the source's fetchedAt, which a cache hit keeps from the original fetch).
 * Without a fetch time the date line is left out rather than guessed.
 */
export function offerNoteLines(offer: Offer, wishText: string, observedAt: string | undefined): string[] {
  const title = cleanTitle(offer.title)
  const url = directUrl(offer)
  const summary = [
    notePrice(offer.price),
    title && !sameTokens(title, wishText) ? title : null,
    noteVolume(offer.volumeL, offer.packCount),
    offer.abv != null ? `${decimal(offer.abv, 1)}%` : null,
    offer.storeName,
    url,
  ].filter(Boolean).join(' · ')

  const conditions = [
    offer.channel === 'online' ? 'Online' : 'In store',
    offer.regularPrice != null && offer.regularPrice > offer.price ? `regular ${notePrice(offer.regularPrice)}` : null,
    offer.validUntil ? `until ${offer.validUntil.slice(0, 10)}` : null,
    stockNote(offer),
  ].filter(Boolean).join(' · ')
  const source = url ? null : offer.provenanceUrl ?? offer.url

  return [
    summary,
    source ? `${conditions} · ${source}` : conditions,
    ...(observedAt ? [`Checked ${vilniusDate(observedAt)} via Scout`] : []),
  ]
}

/** Existing notes stay first and untouched; the new offer becomes another line block. */
export function appendNote(notes: string | null, lines: string[]): string {
  const existing = notes?.trimEnd()
  return existing ? `${existing}\n${lines.join('\n')}` : lines.join('\n')
}

/** Wishes that this search or offer may already cover; the wish the search started from comes first. */
export function findDuplicateWishes(entries: WishlistEntry[], query: string, offerTitle: string, fromWishId?: string | null): WishlistEntry[] {
  const queryTokens = productTokens(query)
  const titleTokens = productTokens(offerTitle)
  const related = (entry: WishlistEntry) => {
    const tokens = productTokens(entry.text)
    if (tokens.length === 0) return false
    return tokens.every((token) => titleTokens.includes(token)) ||
      (queryTokens.length > 0 && queryTokens.every((token) => tokens.includes(token)))
  }
  return entries
    .filter((entry) => entry.id === fromWishId || related(entry))
    .sort((a, b) => Number(b.id === fromWishId) - Number(a.id === fromWishId))
}
