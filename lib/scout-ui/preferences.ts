import { productTokens } from './tokens'
import { normalizeText } from '@/lib/scout/normalize'
import { DEFAULT_CITY, type SortMode } from '@/lib/scout/scoring'

// ---- Recent searches -------------------------------------------------------

export type RecentSearch = { query: string; searchedAt: string }
export const RECENT_LIMIT = 20

const sameQuery = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function recordRecent(list: RecentSearch[], query: string, now = new Date()): RecentSearch[] {
  const trimmed = query.trim()
  if (trimmed.length < 2) return list
  return [{ query: trimmed, searchedAt: now.toISOString() }, ...list.filter((entry) => !sameQuery(entry.query, trimmed))]
    .slice(0, RECENT_LIMIT)
}

export function removeRecent(list: RecentSearch[], query: string): RecentSearch[] {
  return list.filter((entry) => !sameQuery(entry.query, query))
}

export function parseRecent(raw: unknown): RecentSearch[] {
  return Array.isArray(raw)
    ? raw.filter((entry): entry is RecentSearch => typeof entry?.query === 'string' && typeof entry?.searchedAt === 'string')
      .slice(0, RECENT_LIMIT)
    : []
}

// ---- Search preferences ----------------------------------------------------

export const CITIES = ['Vilnius', 'Kaunas', 'Klaipėda', 'Šiauliai', 'Panevėžys', 'Trakai', 'Palanga']

export type ScoutPrefs = {
  /** Home city for pickup rules; null means elsewhere in Lithuania. */
  city: string | null
  sort: SortMode
  includeShipping: boolean
}

export const DEFAULT_PREFS: ScoutPrefs = { city: DEFAULT_CITY, sort: 'perL', includeShipping: false }

export function parsePrefs(raw: unknown): ScoutPrefs {
  if (!raw || typeof raw !== 'object') return DEFAULT_PREFS
  const value = raw as Partial<ScoutPrefs>
  return {
    city: value.city === null || (typeof value.city === 'string' && CITIES.includes(value.city)) ? value.city : DEFAULT_PREFS.city,
    sort: value.sort === 'total' ? 'total' : 'perL',
    includeShipping: value.includeShipping === true,
  }
}

// ---- Excluded keywords -----------------------------------------------------

/**
 * A keyword hides offers whose title contains it, within one search (as in standalone Scout):
 * excluding "spritz" for Aperol must not hide anything in a later, unrelated search.
 */
export type ExcludedKeyword = { id: string; scope: string; keyword: string; addedAt: string }

/** Sizes and word order do not change the scope, so "Aperol 0.7 l" shares rules with "aperol". */
export const keywordScope = (query: string) => productTokens(query).sort().join(' ')

export const keywordId = (query: string, keyword: string) => `${keywordScope(query)}::${normalizeText(keyword)}`

export function addKeyword(list: ExcludedKeyword[], query: string, keyword: string, now = new Date()): ExcludedKeyword[] {
  const trimmed = keyword.trim()
  if (!normalizeText(trimmed) || !keywordScope(query)) return list
  const id = keywordId(query, trimmed)
  if (list.some((entry) => entry.id === id)) return list
  return [...list, { id, scope: keywordScope(query), keyword: trimmed, addedAt: now.toISOString() }]
}

export function removeKeyword(list: ExcludedKeyword[], id: string): ExcludedKeyword[] {
  return list.filter((entry) => entry.id !== id)
}

export function keywordsFor(list: ExcludedKeyword[], query: string): ExcludedKeyword[] {
  const scope = keywordScope(query)
  return list.filter((entry) => entry.scope === scope)
}

/** The first active keyword contained in the title, if any. */
export function excludedBy(keywords: ExcludedKeyword[], title: string): ExcludedKeyword | null {
  const normalized = normalizeText(title)
  return keywords.find((entry) => normalized.includes(normalizeText(entry.keyword))) ?? null
}

export function parseKeywords(raw: unknown): ExcludedKeyword[] {
  return Array.isArray(raw)
    ? raw.filter((entry): entry is ExcludedKeyword =>
      typeof entry?.id === 'string' && typeof entry?.scope === 'string' && typeof entry?.keyword === 'string')
    : []
}
