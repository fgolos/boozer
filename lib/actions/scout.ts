'use server'

import { createClient, getUser } from '@/lib/neon/server'
import type { ActionResult } from '@/lib/types'
import { isCandidateItem, latestReferences, type PurchaseReference } from '@/lib/scout-ui/purchase-match'

const MAX_ITEMS = 25
const MAX_PURCHASES = 300

/**
 * Latest paid prices for catalogue items related to a Scout query, loaded once per search so offers
 * can be compared without per-offer requests or sending the whole purchase history to the browser.
 */
export async function getScoutPurchaseReferences(query: string): Promise<ActionResult<PurchaseReference[]>> {
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 100) return { success: true, data: [] }
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data: items, error: itemsError } = await db
    .from('items')
    .select('id, name, category')
    .eq('user_id', user.id)
  if (itemsError) return { success: false, error: itemsError.message }

  const candidates = (items ?? []).filter((item) => isCandidateItem(query, item.name)).slice(0, MAX_ITEMS)
  if (candidates.length === 0) return { success: true, data: [] }

  const { data: rows, error } = await db
    .from('purchases')
    .select('item_id, unit_volume_ml, unit_price_eur, purchased_at')
    .eq('user_id', user.id)
    .in('item_id', candidates.map((item) => item.id))
    .not('unit_volume_ml', 'is', null)
    .order('purchased_at', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(MAX_PURCHASES)
  if (error) return { success: false, error: error.message }

  return { success: true, data: latestReferences(rows ?? [], candidates) }
}
