'use client'

import { useCallback } from 'react'
import Link from 'next/link'
import PurchaseSearchList from '@/components/PurchaseSearchList'
import type { Purchase } from '@/lib/types'
import { route } from '@/lib/routes'
import { searchPurchasesForStore } from '@/lib/purchase-search'

type Props = {
  storeId: string
  initialPurchases: Purchase[]
  addPurchaseHref: string
}

export default function StorePurchasesSearchList({
  storeId,
  initialPurchases,
  addPurchaseHref,
}: Props) {
  const runSearch = useCallback(
    (supabase: Parameters<typeof searchPurchasesForStore>[0], searchQuery: string, limit?: number) => (
      searchPurchasesForStore(supabase, storeId, searchQuery, limit)
    ),
    [storeId]
  )

  return (
    <PurchaseSearchList
      initialPurchases={initialPurchases}
      canSearch={initialPurchases.length > 0}
      placeholder="Search purchases by item name, item category, or notes…"
      baseHref={route.storeDetail(storeId)}
      buildSearchHref={(query) => route.storeDetailWithQuery(storeId, query)}
      runSearch={runSearch}
      sectionTitle="Purchases"
      sectionActionPlacement="center"
      sectionCountVariant="badge"
      sectionAction={(
        <Link
          href={addPurchaseHref}
          className="inline-flex items-center text-xs text-indigo-600 hover:underline"
        >
          Add purchase
        </Link>
      )}
      includeSpendSummary
      purchaseContext="store"
      emptyNoQuery={(
        <p className="text-sm text-gray-400 text-center py-8">
          No purchases at this store yet.
        </p>
      )}
      noResultsText={(query) => `No purchases found for \"${query}\"`}
    />
  )
}
