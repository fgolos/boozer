'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getUser } from '@/lib/neon/server'
import type { ActionResult, WishlistEntry } from '@/lib/types'
import { loadWishlistEntries } from '@/lib/wishlist-server'

type WishlistMutationResult =
  | ActionResult<WishlistEntry[]>
  | { success: false; error: string; saved: true }

export async function createWishlistEntry(
  text: string,
  notes?: string | null
): Promise<WishlistMutationResult> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { error } = await db
    .from('wishlist_entries')
    .insert({ user_id: user.id, text, notes: notes ?? null })
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath('/')
  const wishlist = await loadWishlistEntries(db, user.id)
  if (!wishlist.success) return { success: false, saved: true, error: `Item was added, but the wishlist could not be refreshed: ${wishlist.error}. Reload the page.` }
  return wishlist
}

export async function updateWishlistEntry(
  id: string,
  updates: Partial<Pick<WishlistEntry, 'text' | 'notes'>>,
  expectedUpdatedAt?: string,
): Promise<WishlistMutationResult> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  let query = db
    .from('wishlist_entries')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
  if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt)
  const { data, error } = await query
    .select()
    .maybeSingle()

  if (error) return { success: false, error: error.message }
  if (!data) return { success: false, error: 'This wishlist item changed or was deleted elsewhere. Copy your edits before reloading.' }
  revalidatePath('/')
  const wishlist = await loadWishlistEntries(db, user.id)
  if (!wishlist.success) return { success: false, saved: true, error: `Item was saved, but the wishlist could not be refreshed: ${wishlist.error}. Reload the page.` }
  return wishlist
}

export async function deleteWishlistEntry(id: string): Promise<ActionResult> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { error } = await db
    .from('wishlist_entries')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) return { success: false, error: error.message }
  revalidatePath('/')
  return { success: true, data: undefined }
}
