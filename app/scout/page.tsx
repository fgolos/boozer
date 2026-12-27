import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { Suspense } from 'react'
import { getUser, createClient } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import { loginPath } from '@/lib/auth-next'
import { route } from '@/lib/routes'
import { loadWishlistEntries } from '@/lib/wishlist-server'
import ScoutApp from './_components/ScoutApp'
import ScoutReturn from './_components/ScoutReturn'

export const metadata: Metadata = {
  title: 'Scout',
}

export default async function ScoutPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; wish?: string; returnTo?: string }>
}) {
  const user = await getUser()
  if (!user) {
    const { q, wish, returnTo } = await searchParams
    redirect(loginPath(route.scout(q, { wish, returnTo })))
  }

  const db = await createClient()
  const wishlist = await loadWishlistEntries(db, user.id)
  if (!wishlist.success) throw new Error(`Could not load wishlist: ${wishlist.error}`)

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Scout" email={user.email} back={<Suspense><ScoutReturn /></Suspense>} />
      <Suspense>
        <ScoutApp wishlist={wishlist.data} />
      </Suspense>
      <BottomNav />
    </div>
  )
}
