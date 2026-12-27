import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import Link from 'next/link'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import WishlistPanel from '@/components/WishlistPanel'
import GeoLocator from '@/components/GeoLocator'
import PurchaseCard from '@/components/PurchaseCard'
import EmptyState from '@/components/EmptyState'
import SectionHeader from '@/components/SectionHeader'
import GeoStoreLink from './GeoStoreLink'
import { Suspense } from 'react'
import SearchResults from './SearchResults'
import HideWhenSearching from './HideWhenSearching'
import { buildItemPplRanges, getPurchasePplColor } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'
import { loadWishlistEntries } from '@/lib/wishlist-server'

export const metadata: Metadata = {
  title: 'Home',
}

export default async function DashboardPage() {
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)

  const [wishlist, { data: stores }, { data: recentPurchases }] =
    await Promise.all([
      loadWishlistEntries(db, user.id),
      db.from('stores').select('*'),
      db
        .from('purchases')
        .select('*, store:stores(*), item:items(*)')
        .order('purchased_at', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(20),
    ])
  if (!wishlist.success) throw new Error(`Could not load wishlist: ${wishlist.error}`)
  const purchases = recentPurchases ?? []
  const itemIds = [...new Set(purchases.map((purchase) => purchase.item_id).filter(Boolean))]

  let itemPplRanges = {}
  if (itemIds.length > 0) {
    const { data: rangeRows } = await db
      .from('purchases')
      .select('item_id, unit_price_eur, unit_volume_ml')
      .in('item_id', itemIds)
    itemPplRanges = buildItemPplRanges(rangeRows ?? [])
  }

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Home" email={user.email} />

      <main className="max-w-2xl mx-auto px-4 pt-4 space-y-5 has-[table]:max-w-6xl">
        <GeoLocator stores={stores ?? []} />

        <WishlistPanel entries={wishlist.data} />

        <GeoStoreLink />

        <div className="space-y-3">
          <Suspense>
            <SearchResults canSearch={purchases.length > 0} />
          </Suspense>

          <Suspense>
            <HideWhenSearching>
              <section className="space-y-3">
                <SectionHeader
                  title="Recent Purchases"
                  count={purchases.length}
                />

                {purchases.length === 0 ? (
                  <EmptyState
                    title="No purchases yet"
                    description="Start tracking your purchases."
                    action={
                      <Link
                        href={route.purchaseNew(ROUTES.home)}
                        className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm"
                      >
                        Add purchase
                      </Link>
                    }
                  />
                ) : (
                  <div className="space-y-3">
                    {purchases.map((purchase) => (
                      <PurchaseCard
                        key={purchase.id}
                        purchase={purchase}
                        returnTo={ROUTES.home}
                        pplColor={getPurchasePplColor(purchase, itemPplRanges)}
                      />
                    ))}
                  </div>
                )}
              </section>
            </HideWhenSearching>
          </Suspense>
        </div>

      </main>

      <BottomNav />
    </div>
  )
}
