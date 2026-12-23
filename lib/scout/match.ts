import { normalizeText, parseSize, type ParsedSize } from './normalize'

export type ParsedQuery = {
  raw: string
  tokens: string[]
  size: ParsedSize | null
}

export type MatchResult = {
  score: number
  kind: 'exact'
}

const SIZE_PATTERN = /(\d+\s*[x×*]\s*)?\d+(?:[.,]\d+)?\s*(ml|cl|dl|ltr|litr|l)(?![a-ząčęėįšųūž])(\s*[x×*]\s*\d+)?/gi

export function tokenize(text: string): string[] {
  return normalizeText(text).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
}

export function parseQuery(raw: string): ParsedQuery {
  const size = parseSize(raw)
  return { raw: raw.trim(), tokens: tokenize(raw.replace(SIZE_PATTERN, ' ')), size }
}

/**
 * Why a query can never match a product, or null when it can. Matching needs at least one Latin-script word
 * or number besides a size; other scripts (e.g. Cyrillic) are dropped by normalization. Checked before any
 * retailer request.
 */
export function queryProblem(raw: string): string | null {
  if (parseQuery(raw).tokens.length > 0) return null
  if (/\p{L}/u.test(raw.replace(SIZE_PATTERN, ' '))) {
    return 'No Latin-script product words: search with the public product or brand name as sold in Lithuania (e.g. "bourbon", not "бурбон").'
  }
  if (parseSize(raw)) return 'Only a bottle size: add the product or brand name.'
  return 'No product words: search with the product or brand name.'
}

/** Text sent to store search engines: sizes are dropped because many shops AND every word. */
export function storeSearchTerm(raw: string): string {
  const stripped = raw.replace(SIZE_PATTERN, ' ').replace(/\s+/g, ' ').trim()
  return stripped.length >= 2 ? stripped : raw.trim()
}

export function matchOffer(query: ParsedQuery, title: string): MatchResult | null {
  if (query.tokens.length === 0) return null
  const titleTokens = tokenize(title)
  if (!query.tokens.every((token) => titleTokens.includes(token))) return null
  return { score: 1, kind: 'exact' }
}
