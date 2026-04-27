'use client'

import Link from 'next/link'
import PurchaseSearchList from '@/components/PurchaseSearchList'
import { ROUTES, route } from '@/lib/routes'
import { searchAllPurchases } from '@/lib/purchase-search'

type Props = {
  canSearch: boolean
}

export default function SearchResults({ canSearch }: Props) {
  return (
    <PurchaseSearchList
      canSearch={canSearch}
      placeholder="Search purchases by item name, item category, store, or notes…"
      baseHref={ROUTES.home}
      buildSearchHref={route.homeWithQuery}
      runSearch={searchAllPurchases}
      sectionTitle="Purchases"
      sectionActionPlacement="center"
      sectionAction={(
        <Link
          href={ROUTES.purchasesNew}
          className="inline-flex items-center text-xs text-indigo-600 hover:underline"
        >
          Add purchase
        </Link>
      )}
      showSectionWhenNoQuery={false}
      gateSectionByResolvedQuery
      noResultsText={(query) => `No purchases found for \"${query}\"`}
    />
  )
}
