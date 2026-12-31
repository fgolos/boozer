'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getUser } from '@/lib/neon/server'
import type { ActionResult } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'
import { matchingPurchaseItems } from '@/lib/purchase-item'
import { BAR_BOTTLE_SELECT, type ActiveStatus, type BarBottle, type BottlePurchase, type BottleSource, type PurchaseOption } from '@/lib/bar'

export type AddBottlesInput = {
  /** Client-generated IDs, one per bottle, so a retried save cannot add stock twice. */
  ids: string[]
  item_id?: string | null
  new_item_name?: string | null
  new_item_category?: string | null
  purchase_id?: string | null
  volume_ml?: number | null
  status: ActiveStatus
  source: BottleSource
  opened_at?: string | null
  notes?: string | null
}

const CONSTRAINT_MESSAGES: Record<string, string> = {
  bar_bottles_opened_check: 'A sealed bottle has no opening date.',
  bar_bottles_finished_check: 'Only a finished bottle has a finishing date, and it cannot be before the opening date.',
  bar_bottles_removal_check: 'Only a removed bottle has a removal reason.',
  bar_bottles_gift_check: 'A gift bottle cannot be linked to a purchase.',
  bar_bottles_notes_check: 'Notes must be 4,000 characters or fewer.',
  bar_bottles_removal_note_check: 'The removal reason must be 1,000 characters or fewer.',
}

function barError(message: string) {
  const constraint = Object.keys(CONSTRAINT_MESSAGES).find((name) => message.includes(name))
  return constraint ? CONSTRAINT_MESSAGES[constraint] : message
}

export async function addBottles(input: AddBottlesInput): Promise<ActionResult<{ count: number; item_id: string }>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  if (input.new_item_name && !input.item_id) {
    // A retry of saved bottles must reach the replay: the Item it created already exists.
    const { data: saved, error: savedError } = await db.from('bar_bottles').select('id').in('id', input.ids).limit(1)
    if (savedError || !saved) return { success: false, error: 'Could not check existing items. Please try again.' }
    if (!saved.length) {
      const matches = await matchingPurchaseItems(db, user.id, input.new_item_name)
      if (!matches) return { success: false, error: 'Could not check existing items. Please try again.' }
      if (matches.length) return { success: false, error: 'This item already exists. Select it from the item suggestions.' }
    }
  }

  const { ids, ...bottle } = input
  const { data, error } = await db.rpc('add_bar_bottles', { p_ids: ids, p_bottle: { ...bottle, user_id: user.id } })
  if (error) return { success: false, error: barError(error.message) }
  revalidatePath(ROUTES.bar)
  revalidatePath(route.itemDetail(data.item_id))
  if (input.new_item_name && !input.item_id) revalidatePath(ROUTES.items)
  return { success: true, data }
}

export type BottleChanges = Partial<Pick<BarBottle,
  'status' | 'opened_at' | 'finished_at' | 'removal_note' | 'notes' | 'volume_ml' | 'source' | 'purchase_id'>>
const EDITABLE = new Set<string>(['status', 'opened_at', 'finished_at', 'removal_note', 'notes', 'volume_ml', 'source', 'purchase_id'])

/** Saves only if nobody else changed the bottle since `expectedUpdatedAt`. */
export async function updateBottle(id: string, changes: BottleChanges, expectedUpdatedAt: string): Promise<ActionResult<BarBottle>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const patch = Object.fromEntries(Object.entries(changes).filter(([key]) => EDITABLE.has(key)))
  const { data, error } = await db
    .from('bar_bottles')
    .update(patch)
    .eq('id', id)
    .eq('updated_at', expectedUpdatedAt)
    .select(BAR_BOTTLE_SELECT)
    .maybeSingle()

  if (error) return { success: false, error: barError(error.message) }
  if (!data) return { success: false, error: 'This bottle changed elsewhere. Check its current state and try again.' }
  revalidatePath(ROUTES.bar)
  revalidatePath(route.bottle(id))
  revalidatePath(route.itemDetail(data.item_id))
  return { success: true, data }
}

/** The bottle as saved, to reconcile a change whose response never arrived. */
export async function getBottle(id: string): Promise<ActionResult<BarBottle>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await db.from('bar_bottles').select(BAR_BOTTLE_SELECT).eq('id', id).maybeSingle()
  if (error) return { success: false, error: error.message }
  if (!data) return { success: false, error: 'This bottle no longer exists.' }
  return { success: true, data }
}

/** Purchases of an Item, newest first, with how many bottles already link to each. */
export async function getPurchaseOptions(itemId: string): Promise<ActionResult<PurchaseOption[]>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await db
    .from('purchases')
    .select('id, purchased_at, quantity, unit_volume_ml, store:stores(name), bottles:bar_bottles(id)')
    .eq('item_id', itemId)
    .order('purchased_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) return { success: false, error: 'Could not load purchases for this item.' }
  const rows = (data ?? []) as unknown as (BottlePurchase & { bottles: { id: string }[] })[]
  return {
    success: true,
    data: rows.map(({ bottles, ...purchase }) => ({ ...purchase, linked: bottles.length })),
  }
}
