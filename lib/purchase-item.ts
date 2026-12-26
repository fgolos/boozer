import type { createClient } from '@/lib/neon/server'
import type { Item } from '@/lib/types'

export type PurchaseItem = Pick<Item, 'id' | 'name' | 'category'>

export function itemNameKey(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

export async function matchingPurchaseItems(db: ReturnType<typeof createClient>, owner: string, name: string): Promise<PurchaseItem[] | null> {
  const key = itemNameKey(name)
  // Allow whitespace variations in the candidate query, then compare literal names, including wildcard characters.
  const pattern = key.replace(/[%_*\\]/g, '_').replaceAll(' ', '%')
  const { data, error, count } = await db.from('items')
    .select('id, name, category', { count: 'exact' })
    .eq('user_id', owner)
    .ilike('name', `%${pattern}%`)
  if (error || !data || (count != null && count > data.length)) {
    console.error('Could not verify purchase item matches', error ?? 'Incomplete catalogue results')
    return null
  }
  return data.filter((item) => itemNameKey(item.name) === key)
}
