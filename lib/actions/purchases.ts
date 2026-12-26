'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getUser } from '@/lib/neon/server'
import type { ActionResult, Purchase } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'
import { matchingPurchaseItems } from '@/lib/purchase-item'

type CreatePurchaseInput = {
  store_id?: string | null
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
  // Inline store creation
  new_store_name?: string | null
  new_store_geo_lat?: number | null
  new_store_geo_lng?: number | null
  // Inline item creation
  new_item_name?: string | null
  new_item_category?: string
}

export async function createPurchase(
  input: CreatePurchaseInput
): Promise<ActionResult<Purchase>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  if (input.new_item_name && !input.item_id) {
    const matches = await matchingPurchaseItems(db, user.id, input.new_item_name)
    if (!matches) return { success: false, error: 'Could not check existing items. Please try again.' }
    if (matches.length) return { success: false, error: 'This item already exists. Select it from the item suggestions.' }
  }

  let store_id = input.store_id ?? null

  // Inline store creation
  if (input.new_store_name && !store_id) {
    const { data: newStore, error: storeError } = await db
      .from('stores')
      .insert({
        user_id: user.id,
        name: input.new_store_name,
        geo_lat: input.new_store_geo_lat ?? null,
        geo_lng: input.new_store_geo_lng ?? null,
      })
      .select()
      .single()

    if (storeError) return { success: false, error: storeError.message }
    store_id = newStore.id
    revalidatePath(ROUTES.stores)
  }

  if (!store_id) return { success: false, error: 'Store is required.' }

  let item_id = input.item_id ?? null

  // Inline item creation
  if (input.new_item_name && !item_id) {
    const normalizedCategory = input.new_item_category?.trim() ?? ''
    if (!normalizedCategory) {
      return { success: false, error: 'Category is required for new items.' }
    }

    const { data: newItem, error: itemError } = await db
      .from('items')
      .insert({
        user_id: user.id,
        name: input.new_item_name,
        category: normalizedCategory,
      })
      .select()
      .single()

    if (itemError) return { success: false, error: itemError.message }
    item_id = newItem.id
  }

  const { data, error } = await db
    .from('purchases')
    .insert({
      user_id: user.id,
      store_id,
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
  revalidatePath(ROUTES.home)
  revalidatePath(ROUTES.purchases)
  if (store_id) revalidatePath(route.storeDetail(store_id))
  if (item_id) revalidatePath(route.itemDetail(item_id))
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
  new_store_name?: string | null
  new_store_geo_lat?: number | null
  new_store_geo_lng?: number | null
  new_item_name?: string | null
  new_item_category?: string
}

export async function updatePurchase(
  id: string,
  updates: UpdatePurchaseInput,
  expectedUpdatedAt?: string,
): Promise<ActionResult<Purchase>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await db.rpc('update_purchase_atomic', {
    p_id: id,
    p_updates: updates,
    p_expected_updated_at: expectedUpdatedAt ?? null,
  })

  if (error) return { success: false, error: error.message }
  if (!data) return { success: false, error: 'This purchase changed or was deleted elsewhere. Copy your edits before reloading.' }
  revalidatePath(ROUTES.home)
  revalidatePath(ROUTES.purchases)
  if (updates.new_store_name && !updates.store_id) revalidatePath(ROUTES.stores)
  if (data.store_id) revalidatePath(route.storeDetail(data.store_id))
  if (data.item_id) revalidatePath(route.itemDetail(data.item_id))
  return { success: true, data }
}

export async function deletePurchase(id: string): Promise<ActionResult> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data: existing } = await db
    .from('purchases')
    .select('store_id, item_id')
    .eq('id', id)
    .single()

  const { error } = await db
    .from('purchases')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)

  if (error) return { success: false, error: error.message }
  revalidatePath(ROUTES.home)
  revalidatePath(ROUTES.purchases)
  if (existing?.store_id) revalidatePath(route.storeDetail(existing.store_id))
  if (existing?.item_id) revalidatePath(route.itemDetail(existing.item_id))
  return { success: true, data: undefined }
}
