import type { createClient } from '@/lib/neon/server'
import { BAR_BOTTLE_SELECT, type BarBottle } from '@/lib/bar'

const PAGE_SIZE = 500

/** All bottles, or one Item's, read page by page so a Data API row cap cannot truncate them. */
export async function loadBarBottles(db: ReturnType<typeof createClient>, itemId?: string): Promise<BarBottle[]> {
  const bottles: BarBottle[] = []
  while (true) {
    let query = db.from('bar_bottles').select(BAR_BOTTLE_SELECT)
    if (itemId) query = query.eq('item_id', itemId)
    const { data, error } = await query.order('id').range(bottles.length, bottles.length + PAGE_SIZE - 1)
    if (error) throw new Error(`Could not load My Bar: ${error.message}`)
    if (!data) throw new Error('My Bar query returned no data.')
    if (!data.length) return bottles
    bottles.push(...data)
  }
}
