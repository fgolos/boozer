import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import WishlistPanel from '@/components/WishlistPanel'
import GeoLocator from '@/components/GeoLocator'
import GeoStoreLink from './GeoStoreLink'
import { Suspense } from 'react'
import SearchResults from './SearchResults'

export const metadata: Metadata = {
  title: 'Dashboard',
}

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: wishlist }, { data: stores }] =
    await Promise.all([
      supabase
        .from('wishlist_entries')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(10),
      supabase.from('stores').select('*'),
    ])

  return (
    <div className="min-h-screen pb-24">
      <PageHeader title="Dashboard" />

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-5">
        <GeoLocator stores={stores ?? []} />

        <WishlistPanel entries={wishlist ?? []} />

        <GeoStoreLink />

        <Suspense>
          <SearchResults />
        </Suspense>
      </main>

      <BottomNav />
    </div>
  )
}
