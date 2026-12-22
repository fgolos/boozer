import { parseQuery } from '@/lib/scout/match'

const ABV_PATTERN = /\d+(?:[.,]\d+)?\s*%(?:\s*(?:vol|alc)\.?)?/gi

/** Words that identify a product, without bottle sizes or ABV. */
export function productTokens(text: string): string[] {
  return parseQuery(text.replace(ABV_PATTERN, ' ')).tokens
}
