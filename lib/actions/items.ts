'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { ActionResult, Item } from '@/lib/types'

export async function createItem(
  name: string,
  category?: string | null,
  default_volume_ml?: number | null
): Promise<ActionResult<Item>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await supabase
    .from('items')
    .insert({
      user_id: user.id,
      name,
      category: category ?? null,
      default_volume_ml: default_volume_ml ?? null,
    })
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath('/items')
  revalidatePath('/')
  return { success: true, data }
}

export async function updateItem(
  id: string,
  updates: Partial<Pick<Item, 'name' | 'category' | 'default_volume_ml'>>
): Promise<ActionResult<Item>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await supabase
    .from('items')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath('/items')
  revalidatePath(`/items/${id}`)
  revalidatePath('/')
  return { success: true, data }
}

export async function deleteItem(id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { error } = await supabase
    .from('items')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) return { success: false, error: error.message }
  revalidatePath('/items')
  revalidatePath('/')
  return { success: true, data: undefined }
}

export async function linkPurchasesToItem(
  itemId: string,
  purchaseIds: string[]
): Promise<ActionResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { error } = await supabase
    .from('purchases')
    .update({ item_id: itemId })
    .in('id', purchaseIds)
    .eq('user_id', user.id)

  if (error) return { success: false, error: error.message }
  revalidatePath(`/items/${itemId}`)
  revalidatePath('/purchases')
  revalidatePath('/')
  return { success: true, data: undefined }
}

export async function unlinkPurchaseFromItem(
  purchaseId: string,
  itemId: string
): Promise<ActionResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { error } = await supabase
    .from('purchases')
    .update({ item_id: null })
    .eq('id', purchaseId)
    .eq('user_id', user.id)

  if (error) return { success: false, error: error.message }
  revalidatePath(`/items/${itemId}`)
  revalidatePath('/purchases')
  revalidatePath('/')
  return { success: true, data: undefined }
}
