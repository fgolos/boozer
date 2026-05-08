'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import EmptyState from '@/components/EmptyState'
import PurchaseSearchList from '@/components/PurchaseSearchList'
import type { Purchase } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'
import { searchAllPurchases } from '@/lib/purchase-search'

type Props = {
  initialPurchases: Purchase[]
}

export default function PurchasesSearchList({ initialPurchases }: Props) {
  const searchParams = useSearchParams()
  const q = searchParams.get('q')
  const returnTo = q ? route.purchasesWithQuery(q) : ROUTES.purchases

  return (
    <PurchaseSearchList
      initialPurchases={initialPurchases}
      canSearch={initialPurchases.length > 0}
      placeholder="Search purchases by item name, item category, store, or notes…"
      baseHref={ROUTES.purchases}
      buildSearchHref={route.purchasesWithQuery}
      runSearch={searchAllPurchases}
      sectionTitle={(hasQuery) => (hasQuery ? 'Search Results' : 'Purchases')}
      includeSpendSummary
      emptyNoQuery={(
        <EmptyState
          title="No purchases yet"
          description="Start tracking your purchases."
          action={
            <Link
              href={route.purchaseNew(ROUTES.purchases)}
              className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm"
            >
              Add purchase
            </Link>
          }
        />
      )}
      noResultsText={(query) => `No purchases found for "${query}"`}
      returnTo={returnTo}
    />
  )
}
