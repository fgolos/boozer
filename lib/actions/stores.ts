'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { ActionResult, Store } from '@/lib/types'

export async function createStore(
  name: string,
  geo_lat?: number | null,
  geo_lng?: number | null
): Promise<ActionResult<Store>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await supabase
    .from('stores')
    .insert({ user_id: user.id, name, geo_lat: geo_lat ?? null, geo_lng: geo_lng ?? null })
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath('/stores')
  revalidatePath('/')
  return { success: true, data }
}

export async function updateStore(
  id: string,
  updates: Partial<Pick<Store, 'name' | 'geo_lat' | 'geo_lng'>>
): Promise<ActionResult<Store>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await supabase
    .from('stores')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath('/stores')
  revalidatePath(`/stores/${id}`)
  revalidatePath('/')
  return { success: true, data }
}

export async function deleteStore(id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  // Check for purchases at this store
  const { count } = await supabase
    .from('purchases')
    .select('id', { count: 'exact', head: true })
    .eq('store_id', id)

  if (count && count > 0) {
    return {
      success: false,
      error: `Cannot delete: this store has ${count} purchase(s). Reassign them first.`,
    }
  }

  const { error } = await supabase
    .from('stores')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) return { success: false, error: error.message }
  revalidatePath('/stores')
  revalidatePath('/')
  return { success: true, data: undefined }
}
