'use server'

import { revalidatePath } from 'next/cache'
import { createClient, getUser } from '@/lib/neon/server'
import type { ActionResult, Item } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'
import { normalizeItemLink, type ItemLinks } from '@/lib/item-links'

type ItemVolumeHistory = {
  previousVolumes: number[]
}

export async function createItem(
  name: string,
  category: string,
  links: Partial<ItemLinks> = {}
): Promise<ActionResult<Item>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const trimmedName = name.trim()
  if (!trimmedName) {
    return { success: false, error: 'Item name is required.' }
  }

  const trimmedCategory = category.trim()
  if (!trimmedCategory) {
    return { success: false, error: 'Category is required.' }
  }

  let normalizedLinks: ItemLinks
  try {
    normalizedLinks = {
      manufacturer_url: normalizeItemLink(links.manufacturer_url),
      diffords_url: normalizeItemLink(links.diffords_url, true),
    }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Invalid URL' }
  }

  // Check for duplicate item name (case-insensitive)
  const { count } = await db
    .from('items')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .ilike('name', trimmedName)

  if (count && count > 0) {
    return { success: false, error: 'An item with this name already exists.' }
  }

  const { data, error } = await db
    .from('items')
    .insert({
      user_id: user.id,
      name: trimmedName,
      category: trimmedCategory,
      ...normalizedLinks,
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
  updates: Partial<Pick<Item, 'name' | 'category' | 'manufacturer_url' | 'diffords_url'>>,
  expectedUpdatedAt?: string,
): Promise<ActionResult<Item>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  if (typeof updates.category === 'string') {
    const normalizedCategory = updates.category.trim()
    if (!normalizedCategory) {
      return { success: false, error: 'Category is required.' }
    }
    updates = { ...updates, category: normalizedCategory }
  }

  try {
    if ('manufacturer_url' in updates) updates = { ...updates, manufacturer_url: normalizeItemLink(updates.manufacturer_url) }
    if ('diffords_url' in updates) updates = { ...updates, diffords_url: normalizeItemLink(updates.diffords_url, true) }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Invalid URL' }
  }

  let query = db
    .from('items')
    .update(updates)
    .eq('id', id)
    .eq('user_id', user.id)
  if (expectedUpdatedAt) query = query.eq('updated_at', expectedUpdatedAt)
  const { data, error } = await query
    .select()
    .maybeSingle()

  if (error) return { success: false, error: error.message }
  if (!data) return { success: false, error: 'This item changed or was deleted elsewhere. Copy your edits before reloading.' }
  revalidatePath(ROUTES.items)
  revalidatePath(route.itemDetail(id))
  revalidatePath(ROUTES.home)
  return { success: true, data }
}

export async function getItemVolumeHistory(
  itemId: string
): Promise<ActionResult<ItemVolumeHistory>> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { data, error } = await db
    .from('purchases')
    .select('unit_volume_ml')
    .eq('user_id', user.id)
    .eq('item_id', itemId)
    .not('unit_volume_ml', 'is', null)

  if (error) return { success: false, error: error.message }

  const previousVolumes = Array.from(
    new Set(
      (data ?? [])
        .map((row) => row.unit_volume_ml)
        .filter((value): value is number => value != null && Number.isInteger(value) && value > 0)
    )
  ).sort((a, b) => a - b)

  return {
    success: true,
    data: {
      previousVolumes,
    },
  }
}

export async function deleteItem(id: string): Promise<ActionResult> {
  const db = await createClient()
  const user = await getUser()
  if (!user) return { success: false, error: 'Not authenticated' }

  const { count, error: countError } = await db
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

  const { count: bottles, error: bottleError } = await db
    .from('bar_bottles')
    .select('id', { count: 'exact', head: true })
    .eq('item_id', id)

  if (bottleError) return { success: false, error: bottleError.message }

  if (bottles && bottles > 0) {
    return {
      success: false,
      error: `Cannot delete: this item is tracked in My Bar (${bottles} bottle(s), including finished or removed ones).`,
    }
  }

  const { error } = await db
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
        error: 'Cannot delete: this item is still referenced by purchases or My Bar bottles.',
      }
    }
    return { success: false, error: error.message }
  }
  revalidatePath(ROUTES.items)
  revalidatePath(ROUTES.home)
  return { success: true, data: undefined }
}
