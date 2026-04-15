'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { ActionResult, WishlistEntry } from '@/lib/types'

export async function createWishlistEntry(
  text: string,
  notes?: string | null
): Promise<ActionResult<WishlistEntry>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await supabase
    .from('wishlist_entries')
    .insert({ user_id: user.id, text, notes: notes ?? null })
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath('/wishlist')
  revalidatePath('/')
  return { success: true, data }
}

export async function updateWishlistEntry(
  id: string,
  updates: Partial<Pick<WishlistEntry, 'text' | 'notes'>>
): Promise<ActionResult<WishlistEntry>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await supabase
    .from('wishlist_entries')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath('/wishlist')
  revalidatePath('/')
  return { success: true, data }
}

export async function deleteWishlistEntry(id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { error } = await supabase
    .from('wishlist_entries')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) return { success: false, error: error.message }
  revalidatePath('/wishlist')
  revalidatePath('/')
  return { success: true, data: undefined }
}
