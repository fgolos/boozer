export type ShoppingPurchase = {
  id: string
  store_id: string
  purchased_at: string
  created_at: string
  quantity: number
  unit_price_eur: string | number
  unit_volume_ml: number | null
  legacy_name: string | null
  store: { name: string } | null
  item: { name: string } | null
}

export type ShoppingGroup = {
  key: string
  storeId: string
  storeName: string
  purchasedAt: string
  /** Euro cents, so the group and combined totals add up exactly. */
  totalCents: number
  purchases: ShoppingPurchase[]
}

const groupKey = (purchase: Pick<ShoppingPurchase, 'purchased_at' | 'store_id'>) => `${purchase.purchased_at}|${purchase.store_id}`

/**
 * The oldest date needed for the newest `limit` store/date groups, from rows sorted newest
 * first. Loading every purchase from that date on keeps the group totals complete.
 */
export function shoppingCutoff(rows: Pick<ShoppingPurchase, 'purchased_at' | 'store_id'>[], limit = 5): string | null {
  const keys = new Set<string>()
  for (const row of rows) {
    keys.add(groupKey(row))
    if (keys.size === limit) return row.purchased_at
  }
  return rows.at(-1)?.purchased_at ?? null
}

/** Purchases from the same store on the same day form one shopping group, newest first. */
export function recentShoppingGroups(purchases: ShoppingPurchase[], limit = 5): ShoppingGroup[] {
  const groups = new Map<string, ShoppingGroup>()
  const latest = new Map<string, string>()
  for (const purchase of purchases) {
    const key = groupKey(purchase)
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        storeId: purchase.store_id,
        storeName: purchase.store?.name ?? 'Unknown store',
        purchasedAt: purchase.purchased_at,
        totalCents: 0,
        purchases: [],
      }
      groups.set(key, group)
    }
    group.totalCents += Math.round(purchase.quantity * Number(purchase.unit_price_eur) * 100)
    group.purchases.push(purchase)
    if (purchase.created_at > (latest.get(key) ?? '')) latest.set(key, purchase.created_at)
  }
  return [...groups.values()]
    .sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt)
      || latest.get(b.key)!.localeCompare(latest.get(a.key)!)
      || a.key.localeCompare(b.key))
    .slice(0, limit)
    .map((group) => ({
      ...group,
      purchases: group.purchases.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)),
    }))
}
