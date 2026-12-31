import { describe, expect, it } from 'vitest'
import { recentShoppingGroups, shoppingCutoff, type ShoppingPurchase } from '@/lib/recent-shopping'

let next = 0
function purchase(store: string, date: string, overrides: Partial<ShoppingPurchase> = {}): ShoppingPurchase {
  next++
  return {
    id: `p${String(next).padStart(2, '0')}`,
    store_id: store,
    purchased_at: date,
    created_at: `${date}T10:00:${String(next).padStart(2, '0')}Z`,
    quantity: 1,
    unit_price_eur: '10.00',
    unit_volume_ml: 700,
    legacy_name: null,
    store: { name: store.toUpperCase() },
    item: { name: `Item ${next}` },
    ...overrides,
  }
}

describe('shoppingCutoff', () => {
  it('returns the date of the fifth distinct store/date group', () => {
    const rows = [
      { purchased_at: '2026-05-09', store_id: 'a' },
      { purchased_at: '2026-05-09', store_id: 'a' },
      { purchased_at: '2026-05-09', store_id: 'b' },
      { purchased_at: '2026-05-08', store_id: 'a' },
      { purchased_at: '2026-05-07', store_id: 'c' },
      { purchased_at: '2026-05-06', store_id: 'c' },
      { purchased_at: '2026-05-01', store_id: 'd' },
    ]
    expect(shoppingCutoff(rows, 5)).toBe('2026-05-06')
    expect(shoppingCutoff(rows.slice(0, 2), 5)).toBe('2026-05-09')
    expect(shoppingCutoff([], 5)).toBeNull()
  })
})

describe('recentShoppingGroups', () => {
  it('groups same-store same-day purchases and totals every line in exact cents', () => {
    const groups = recentShoppingGroups([
      purchase('a', '2026-05-09', { quantity: 3, unit_price_eur: '0.10' }),
      purchase('a', '2026-05-09', { unit_price_eur: '0.20' }),
      purchase('b', '2026-05-09', { quantity: 2, unit_price_eur: '12.49' }),
    ])
    expect(groups.map((group) => [group.storeName, group.purchases.length, group.totalCents])).toEqual([
      ['B', 1, 2498],
      ['A', 2, 50],
    ])
  })

  it('orders groups by date, then the latest entry, and keeps only the newest groups', () => {
    const rows = [
      purchase('old', '2026-05-01'),
      purchase('a', '2026-05-03'),
      purchase('b', '2026-05-03', { created_at: '2026-05-04T08:00:00Z' }),
      purchase('a', '2026-05-03', { created_at: '2026-05-05T08:00:00Z' }),
      purchase('c', '2026-05-02'),
    ]
    expect(recentShoppingGroups(rows, 2).map((group) => group.storeId)).toEqual(['a', 'b'])
    expect(recentShoppingGroups(rows, 5).map((group) => group.storeId)).toEqual(['a', 'b', 'c', 'old'])
  })
})
