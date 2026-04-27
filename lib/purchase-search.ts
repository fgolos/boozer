import type { createClient } from '@/lib/supabase/client'
import { comparePurchasesByRecency } from '@/lib/types'
import type { Purchase } from '@/lib/types'

type SupabaseClient = ReturnType<typeof createClient>

function mergeAndSortByRecency(groups: Array<Purchase[] | null | undefined>): Purchase[] {
  const seen = new Set<string>()
  const merged: Purchase[] = []

  for (const group of groups) {
    for (const purchase of group ?? []) {
      if (seen.has(purchase.id)) {
        continue
      }
      seen.add(purchase.id)
      merged.push(purchase)
    }
  }

  merged.sort(comparePurchasesByRecency)
  return merged.slice(0, 50)
}

export async function searchAllPurchases(
  supabase: SupabaseClient,
  searchQuery: string
): Promise<Purchase[]> {
  const [{ data: byName }, { data: byItem }, { data: byStore }, { data: byNotes }, { data: byItemCategory }] = await Promise.all([
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .ilike('legacy_name', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
    // !inner forces an inner join so PostgREST filters on item.name work correctly
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items!inner(*)')
      .ilike('item.name', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
    // !inner forces an inner join so PostgREST filters on store.name work correctly
    supabase
      .from('purchases')
      .select('*, store:stores!inner(*), item:items(*)')
      .ilike('store.name', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .ilike('notes', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
    // !inner forces an inner join so PostgREST filters on item.category work correctly
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items!inner(*)')
      .ilike('item.category', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
  ])

  return mergeAndSortByRecency([
    byName,
    byItem,
    byStore,
    byNotes,
    byItemCategory,
  ])
}

export async function searchPurchasesForStore(
  supabase: SupabaseClient,
  storeId: string,
  searchQuery: string
): Promise<Purchase[]> {
  const [{ data: byName }, { data: byItem }, { data: byNotes }, { data: byItemCategory }] = await Promise.all([
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .eq('store_id', storeId)
      .ilike('legacy_name', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
    // !inner forces an inner join so PostgREST filters on item.name work correctly
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items!inner(*)')
      .eq('store_id', storeId)
      .ilike('item.name', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .eq('store_id', storeId)
      .ilike('notes', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
    // !inner forces an inner join so PostgREST filters on item.category work correctly
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items!inner(*)')
      .eq('store_id', storeId)
      .ilike('item.category', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
  ])

  return mergeAndSortByRecency([
    byName,
    byItem,
    byNotes,
    byItemCategory,
  ])
}

export async function searchPurchasesForItem(
  supabase: SupabaseClient,
  itemId: string,
  searchQuery: string
): Promise<Purchase[]> {
  const [{ data: byStore }, { data: byNotes }] = await Promise.all([
    supabase
      .from('purchases')
      .select('*, store:stores!inner(*), item:items(*)')
      .eq('item_id', itemId)
      .ilike('store.name', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .eq('item_id', itemId)
      .ilike('notes', `%${searchQuery}%`)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50),
  ])

  return mergeAndSortByRecency([byStore, byNotes])
}
