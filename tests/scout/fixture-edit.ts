import { readFileSync } from 'node:fs'
import path from 'node:path'
import * as cheerio from 'cheerio'
import type { Cheerio } from 'cheerio'
import type { AnyNode } from 'domhandler'

export const fixture = (name: string) => readFileSync(path.join(__dirname, 'fixtures', name), 'utf8')

export type CardEdit = (card: Cheerio<AnyNode>) => unknown

/**
 * Returns a copy of saved retailer HTML with one product card edited, as a retailer markup change would.
 * Throws unless exactly one `cardSelector` card contains `title`.
 */
export function editCard(html: string, cardSelector: string, title: string, edit: CardEdit): string {
  const $ = cheerio.load(html)
  const cards = $(cardSelector).filter((_, el) => $(el).text().includes(title))
  if (cards.length !== 1) throw new Error(`expected one "${cardSelector}" card containing "${title}", found ${cards.length}`)
  edit(cards)
  return $.html()
}
