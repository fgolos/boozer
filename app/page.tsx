import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import BottomNav from '@/components/BottomNav'
import WishlistPanel from '@/components/WishlistPanel'
import PurchaseCard from '@/components/PurchaseCard'
import GeoLocator from '@/components/GeoLocator'
import GeoStoreLink from './GeoStoreLink'
import { Suspense } from 'react'
import SearchResults from './SearchResults'

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: wishlist }, { data: recentPurchases }, { data: stores }] =
    await Promise.all([
      supabase
        .from('wishlist_entries')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(10),
      supabase
        .from('purchases')
        .select('*, store:stores(*), item:items(*)')
        .order('purchased_at', { ascending: false })
        .limit(20),
      supabase.from('stores').select('*'),
    ])

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between shadow-sm">
        <h1 className="font-bold text-lg text-indigo-600">🍾 Boozer</h1>
        <form action="/auth/signout" method="POST">
          <Link
            href="/auth/signout"
            className="text-xs text-gray-400 hover:text-gray-600"
          >
            Sign out
          </Link>
        </form>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-5">
        <GeoLocator stores={stores ?? []} />

        <Suspense>
          <SearchResults />
        </Suspense>

        <GeoStoreLink />

        <WishlistPanel entries={wishlist ?? []} />

        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-gray-800">Recent Purchases</h2>
            <Link href="/purchases" className="text-xs text-indigo-500 hover:underline">
              View all
            </Link>
          </div>
          {recentPurchases?.length ? (
            <div className="space-y-3">
              {recentPurchases.map((p) => (
                <PurchaseCard key={p.id} purchase={p} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-gray-400 text-center py-8">
              No purchases yet.{' '}
              <Link href="/purchases/new" className="text-indigo-500 hover:underline">
                Add your first one!
              </Link>
            </p>
          )}
        </section>
      </main>

      <BottomNav />
    </div>
  )
}
