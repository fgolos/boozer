'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import PurchaseSearchList from '@/components/PurchaseSearchList'
import { ROUTES, route } from '@/lib/routes'
import { searchAllPurchases } from '@/lib/purchase-search'

type Props = {
  canSearch: boolean
}

export default function SearchResults({ canSearch }: Props) {
  const searchParams = useSearchParams()
  const q = searchParams.get('q')
  const returnTo = q ? route.homeWithQuery(q) : ROUTES.home

  return (
    <PurchaseSearchList
      canSearch={canSearch}
      placeholder="Search purchases by item name, item category, store, or notes…"
      baseHref={ROUTES.home}
      buildSearchHref={route.homeWithQuery}
      runSearch={searchAllPurchases}
      returnTo={returnTo}
      sectionTitle="Purchases"
      sectionActionPlacement="center"
      sectionAction={(
        <Link
          href={route.purchaseNew(returnTo)}
          className="inline-flex items-center text-xs text-indigo-600 hover:underline"
        >
          Add purchase
        </Link>
      )}
      showSectionWhenNoQuery={false}
      gateSectionByResolvedQuery
      noResultsText={(query) => `No purchases found for "${query}"`}
    />
  )
}
