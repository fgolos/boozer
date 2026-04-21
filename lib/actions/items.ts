'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { ActionResult, Item } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'

export async function createItem(
  name: string,
  category: string,
  default_volume_ml?: number | null
): Promise<ActionResult<Item>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const normalizedCategory = category.trim()
  if (!normalizedCategory) {
    return { success: false, error: 'Category is required.' }
  }

  const { data, error } = await supabase
    .from('items')
    .insert({
      user_id: user.id,
      name,
      category: normalizedCategory,
      default_volume_ml: default_volume_ml ?? null,
    })
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath(ROUTES.items)
  revalidatePath(ROUTES.home)
  return { success: true, data }
}

export async function updateItem(
  id: string,
  updates: Partial<Pick<Item, 'name' | 'category' | 'default_volume_ml'>>
): Promise<ActionResult<Item>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  if (typeof updates.category === 'string') {
    const normalizedCategory = updates.category.trim()
    if (!normalizedCategory) {
      return { success: false, error: 'Category is required.' }
    }
    updates = { ...updates, category: normalizedCategory }
  }

  const { data, error } = await supabase
    .from('items')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath(ROUTES.items)
  revalidatePath(route.itemDetail(id))
  revalidatePath(ROUTES.home)
  return { success: true, data }
}

export async function deleteItem(id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { count, error: countError } = await supabase
    .from('purchases')
    .select('id', { count: 'exact', head: true })
    .eq('item_id', id)

  if (countError) return { success: false, error: countError.message }

  if (count && count > 0) {
    return {
      success: false,
      error: `Cannot delete: this item has ${count} purchase(s). Delete or reassign them first.`,
    }
  }

  const { error } = await supabase
    .from('items')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) {
    const isReferenceError = error.message.toLowerCase().includes('foreign key')
      || error.message.toLowerCase().includes('violates')
      || error.message.toLowerCase().includes('constraint')
    if (isReferenceError) {
      return {
        success: false,
        error: 'Cannot delete: this item is still referenced by purchases. Delete or reassign those purchases first.',
      }
    }
    return { success: false, error: error.message }
  }
  revalidatePath(ROUTES.items)
  revalidatePath(ROUTES.home)
  return { success: true, data: undefined }
}
