'use client'

import { useState } from 'react'
import Link from 'next/link'
import SpendSummary from '@/components/SpendSummary'
import SectionHeader from '@/components/SectionHeader'
import type { Item, SpendPurchase } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'

type ItemWithCount = Item & {
  purchase_count: number
}

type Props = {
  items: ItemWithCount[]
  purchases: Array<SpendPurchase & { item_id: string | null }>
}

export default function ItemsList({ items: initialItems, purchases }: Props) {
  const [filterQuery, setFilterQuery] = useState('')
  const items = initialItems

  const normalizedFilter = filterQuery.trim().toLowerCase()
  const hasQuery = normalizedFilter.length > 0
  const showSearch = hasQuery || items.length > 0
  const filteredItems = normalizedFilter
    ? items.filter(
        (item) =>
          item.name.toLowerCase().includes(normalizedFilter) ||
          item.category.toLowerCase().includes(normalizedFilter)
      )
    : items
  const filteredItemIds = new Set(filteredItems.map((item) => item.id))
  const filteredPurchases = purchases.filter(
    (purchase) => purchase.item_id != null && filteredItemIds.has(purchase.item_id)
  )

  return (
    <div className="max-w-lg mx-auto px-4 pt-4 pb-8">
      {showSearch && (
        <div className="relative mb-3">
          <input
            type="search"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Search items by name or category…"
            className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white shadow-sm"
          />
        </div>
      )}

      <SpendSummary purchases={filteredPurchases} className="mt-0 mb-3" />

      {items.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No items yet.</p>
      ) : filteredItems.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No items match your filter.</p>
      ) : (
        <>
          <div className="mb-2">
            <SectionHeader title="Saved Items" count={filteredItems.length} />
          </div>

          <ul className="space-y-2">
            {filteredItems.map((item) => (
              <li key={item.id} className="bg-white rounded-xl border border-gray-200 px-3 py-2 shadow-sm">
                <Link
                  href={route.itemDetail(item.id, ROUTES.items)}
                  className="flex-1 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{item.name}</p>
                      <span
                        className="inline-flex items-center justify-center rounded-full bg-gray-100 text-gray-700 text-[11px] font-semibold px-2 py-0.5 shrink-0"
                        title={`${item.purchase_count} purchase${item.purchase_count === 1 ? '' : 's'}`}
                      >
                        {item.purchase_count}
                      </span>
                    </div>
                    <span className="text-xs text-gray-500 shrink-0 text-right">{item.category}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
