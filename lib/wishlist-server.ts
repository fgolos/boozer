import type { createClient } from '@/lib/neon/server'
import type { ActionResult, WishlistEntry } from '@/lib/types'
import { orderWishlistEntries } from '@/lib/wishlist-order'

export async function loadWishlistEntries(
  db: Awaited<ReturnType<typeof createClient>>,
  userId: string,
): Promise<ActionResult<WishlistEntry[]>> {
  const entries: WishlistEntry[] = []
  let lastId: string | undefined

  while (true) {
    let query = db.from('wishlist_entries').select('*').eq('user_id', userId)
      .order('id', { ascending: true }).limit(500)
    if (lastId) query = query.gt('id', lastId)
    const { data, error } = await query
    if (error) return { success: false, error: error.message }
    if (!data) return { success: false, error: 'Wishlist query returned no data.' }
    if (data.length === 0) break
    entries.push(...data)
    lastId = data[data.length - 1].id
  }

  return { success: true, data: orderWishlistEntries(entries) }
}
