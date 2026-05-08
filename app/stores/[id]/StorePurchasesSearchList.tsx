'use client'

import { useCallback } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import PurchaseSearchList from '@/components/PurchaseSearchList'
import type { Purchase } from '@/lib/types'
import { route } from '@/lib/routes'
import { searchPurchasesForStore } from '@/lib/purchase-search'

type Props = {
  storeId: string
  initialPurchases: Purchase[]
}

export default function StorePurchasesSearchList({
  storeId,
  initialPurchases,
}: Props) {
  const searchParams = useSearchParams()
  const q = searchParams.get('q')
  const parentReturnTo = searchParams.get('returnTo') ?? undefined
  const returnTo = q
    ? route.storeDetailWithQuery(storeId, q, parentReturnTo)
    : route.storeDetail(storeId, parentReturnTo)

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
      baseHref={route.storeDetail(storeId, parentReturnTo)}
      buildSearchHref={(query) => route.storeDetailWithQuery(storeId, query, parentReturnTo)}
      runSearch={runSearch}
      sectionTitle="Purchases"
      sectionActionPlacement="center"
      sectionCountVariant="badge"
      sectionAction={(
        <Link
          href={route.purchaseNewWithStore(storeId, returnTo)}
          className="inline-flex items-center text-xs text-indigo-600 hover:underline"
        >
          Add purchase
        </Link>
      )}
      includeSpendSummary
      purchaseContext="store"
      returnTo={returnTo}
      emptyNoQuery={(
        <p className="text-sm text-gray-400 text-center py-8">
          No purchases at this store yet.
        </p>
      )}
      noResultsText={(query) => `No purchases found for \"${query}\"`}
    />
  )
}
