'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { ActionResult, Purchase } from '@/lib/types'

type CreatePurchaseInput = {
  store_id: string
  legacy_name?: string | null
  purchased_at: string
  quantity: number
  unit_volume_ml?: number | null
  unit_price_eur: number
  fx_currency?: string | null
  fx_unit_price?: number | null
  product_url?: string | null
  notes?: string | null
  item_id?: string | null
  // Inline item creation
  new_item_name?: string | null
  new_item_category?: string
  new_item_default_volume_ml?: number | null
}

export async function createPurchase(
  input: CreatePurchaseInput
): Promise<ActionResult<Purchase>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  let item_id = input.item_id ?? null

  // Inline item creation
  if (input.new_item_name && !item_id) {
    const normalizedCategory = input.new_item_category?.trim() ?? ''
    if (!normalizedCategory) {
      return { success: false, error: 'Category is required for new items.' }
    }

    const { data: newItem, error: itemError } = await supabase
      .from('items')
      .insert({
        user_id: user.id,
        name: input.new_item_name,
        category: normalizedCategory,
        default_volume_ml: input.new_item_default_volume_ml ?? null,
      })
      .select()
      .single()

    if (itemError) return { success: false, error: itemError.message }
    item_id = newItem.id
  }

  const { data, error } = await supabase
    .from('purchases')
    .insert({
      user_id: user.id,
      store_id: input.store_id,
      legacy_name: input.legacy_name ?? null,
      purchased_at: input.purchased_at,
      quantity: input.quantity,
      unit_volume_ml: input.unit_volume_ml ?? null,
      unit_price_eur: input.unit_price_eur,
      fx_currency: input.fx_currency ?? null,
      fx_unit_price: input.fx_unit_price ?? null,
      product_url: input.product_url ?? null,
      notes: input.notes ?? null,
      item_id,
    })
    .select('*, store:stores(*), item:items(*)')
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath('/')
  revalidatePath('/purchases')
  revalidatePath(`/stores/${input.store_id}`)
  if (item_id) revalidatePath(`/items/${item_id}`)
  return { success: true, data }
}

type UpdatePurchaseInput = Partial<
  Pick<
    CreatePurchaseInput,
    | 'store_id'
    | 'legacy_name'
    | 'purchased_at'
    | 'quantity'
    | 'unit_volume_ml'
    | 'unit_price_eur'
    | 'fx_currency'
    | 'fx_unit_price'
    | 'product_url'
    | 'notes'
    | 'item_id'
  >
> & {
  new_item_name?: string | null
  new_item_category?: string
  new_item_default_volume_ml?: number | null
}

export async function updatePurchase(
  id: string,
  updates: UpdatePurchaseInput
): Promise<ActionResult<Purchase>> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const payload = { ...updates }
  let item_id = payload.item_id

  if (!item_id && payload.new_item_name) {
    const normalizedCategory = payload.new_item_category?.trim() ?? ''
    if (!normalizedCategory) {
      return { success: false, error: 'Category is required for new items.' }
    }

    const { data: newItem, error: itemError } = await supabase
      .from('items')
      .insert({
        user_id: user.id,
        name: payload.new_item_name,
        category: normalizedCategory,
        default_volume_ml: payload.new_item_default_volume_ml ?? null,
      })
      .select()
      .single()

    if (itemError) return { success: false, error: itemError.message }
    item_id = newItem.id
  }

  delete payload.new_item_name
  delete payload.new_item_category
  delete payload.new_item_default_volume_ml

  payload.item_id = item_id

  const { data, error } = await supabase
    .from('purchases')
    .update(payload)
    .eq('id', id)
    .eq('user_id', user.id)
    .select('*, store:stores(*), item:items(*)')
    .single()

  if (error) return { success: false, error: error.message }
  revalidatePath('/')
  revalidatePath('/purchases')
  if (data.store_id) revalidatePath(`/stores/${data.store_id}`)
  if (data.item_id) revalidatePath(`/items/${data.item_id}`)
  return { success: true, data }
}

export async function deletePurchase(id: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data: existing } = await supabase
    .from('purchases')
    .select('store_id, item_id')
    .eq('id', id)
    .single()

  const { error } = await supabase
    .from('purchases')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) return { success: false, error: error.message }
  revalidatePath('/')
  revalidatePath('/purchases')
  if (existing?.store_id) revalidatePath(`/stores/${existing.store_id}`)
  if (existing?.item_id) revalidatePath(`/items/${existing.item_id}`)
  return { success: true, data: undefined }
}
