'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getUser } from '@/lib/neon/server'
import type { ActionResult, Purchase } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'
import { matchingPurchaseItems } from '@/lib/purchase-item'

type CreatePurchaseInput = {
  /** Client-generated, so a retried save returns the saved purchase instead of a duplicate. */
  id: string
  /** Sealed My Bar bottles to add with the purchase, 0..quantity. */
  bar_quantity?: number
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

/** Saves the purchase, any inline store or item, and its My Bar bottles in one transaction. */
export async function createPurchase(
  input: CreatePurchaseInput
): Promise<ActionResult<Purchase & { bar_bottle_count: number }>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  if (input.new_item_name && !input.item_id) {
    // A retry of a saved purchase must reach the replay: the Item it created already exists.
    const { data: saved, error: savedError } = await db.from('purchases').select('id').eq('id', input.id).maybeSingle()
    if (savedError) return { success: false, error: 'Could not check existing items. Please try again.' }
    if (!saved) {
      const matches = await matchingPurchaseItems(db, user.id, input.new_item_name)
      if (!matches) return { success: false, error: 'Could not check existing items. Please try again.' }
      if (matches.length) return { success: false, error: 'This item already exists. Select it from the item suggestions.' }
    }
  }

  const { id, bar_quantity = 0, ...purchase } = input
  const { data, error } = await db.rpc('create_purchase_atomic', {
    p_id: id,
    p_purchase: { ...purchase, user_id: user.id },
    p_bar_quantity: bar_quantity,
  })

  if (error) return { success: false, error: error.message }
  revalidatePath(ROUTES.home)
  revalidatePath(ROUTES.purchases)
  if (input.new_store_name && !input.store_id) revalidatePath(ROUTES.stores)
  if (data.bar_bottle_count) revalidatePath(ROUTES.bar)
  revalidatePath(route.storeDetail(data.store_id))
  revalidatePath(route.itemDetail(data.item_id))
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
  revalidatePath(ROUTES.bar)
  if (existing?.store_id) revalidatePath(route.storeDetail(existing.store_id))
  if (existing?.item_id) revalidatePath(route.itemDetail(existing.item_id))
  return { success: true, data: undefined }
}
