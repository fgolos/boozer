import { parseQuery } from '@/lib/scout/match'

const ABV_PATTERN = /\d+(?:[.,]\d+)?\s*%(?:\s*(?:vol|alc)\.?)?/gi

/** Words that identify a product, without bottle sizes or ABV. */
export function productTokens(text: string): string[] {
  return parseQuery(text.replace(ABV_PATTERN, ' ')).tokens
}

/** The ABV stated in a text, e.g. 41.4 for "Hendrick's 41,4% 0,7 l"; null when absent or ambiguous. */
export function statedAbv(text: string): number | null {
  const values = new Set([...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((match) => Number(match[1].replace(',', '.'))))
  return values.size === 1 ? [...values][0] : null
}
