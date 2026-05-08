'use client'

import { useCallback } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import PurchaseSearchList from '@/components/PurchaseSearchList'
import type { Purchase } from '@/lib/types'
import { route } from '@/lib/routes'
import { searchPurchasesForItem } from '@/lib/purchase-search'

type Props = {
  itemId: string
  initialPurchases: Purchase[]
}

export default function ItemPurchasesSearchList({
  itemId,
  initialPurchases,
}: Props) {
  const searchParams = useSearchParams()
  const q = searchParams.get('q')
  const parentReturnTo = searchParams.get('returnTo') ?? undefined
  const returnTo = q
    ? route.itemDetailWithQuery(itemId, q, parentReturnTo)
    : route.itemDetail(itemId, parentReturnTo)

  const runSearch = useCallback(
    (supabase: Parameters<typeof searchPurchasesForItem>[0], searchQuery: string, limit?: number) => (
      searchPurchasesForItem(supabase, itemId, searchQuery, limit)
    ),
    [itemId]
  )

  return (
    <PurchaseSearchList
      initialPurchases={initialPurchases}
      canSearch={initialPurchases.length > 0}
      placeholder="Search purchases by store, or notes…"
      baseHref={route.itemDetail(itemId, parentReturnTo)}
      buildSearchHref={(query) => route.itemDetailWithQuery(itemId, query, parentReturnTo)}
      runSearch={runSearch}
      sectionTitle="Purchases"
      sectionActionPlacement="center"
      sectionCountVariant="badge"
      sectionAction={(
        <Link
          href={route.purchaseNewWithItem(itemId, returnTo)}
          className="inline-flex items-center text-xs text-indigo-600 hover:underline"
        >
          Add purchase
        </Link>
      )}
      includeSpendSummary
      purchaseContext="item"
      returnTo={returnTo}
      emptyNoQuery={(
        <p className="text-sm text-gray-400 text-center py-8">
          No purchases for this item yet.
        </p>
      )}
      noResultsText={(query) => `No purchases found for \"${query}\"`}
    />
  )
}
