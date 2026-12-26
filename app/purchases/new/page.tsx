import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import { Suspense } from 'react'
import PurchaseForm from '@/app/purchases/_components/PurchaseForm'
import { ROUTES } from '@/lib/routes'
import { wishlistPurchasePrefill } from '@/lib/wishlist-prefill'
import { matchingPurchaseItems } from '@/lib/purchase-item'
import { Notice } from '@/components/ui/States'
import { ButtonLink } from '@/components/ui/Button'

export const metadata: Metadata = {
  title: 'Add Purchase',
}

export default async function NewPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string; from_wishlist?: string | string[] }>
}) {
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)

  const { returnTo, from_wishlist } = await searchParams
  const cancelHref = returnTo ?? (from_wishlist ? ROUTES.home : ROUTES.purchases)

  const [{ data: latestPurchase }, { data: entry, error: wishlistError }] = await Promise.all([
    db.from('purchases').select('store_id').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    typeof from_wishlist === 'string' && from_wishlist
      ? db.from('wishlist_entries').select('id, text, notes').eq('id', from_wishlist).eq('user_id', user.id).maybeSingle()
      : { data: null, error: null },
  ])
  if (wishlistError) console.error('Could not load Wishlist purchase prefill', wishlistError)
  const matches = entry ? await matchingPurchaseItems(db, user.id, entry.text) : []
  const wishlist = entry ? {
    id: entry.id,
    name: entry.text,
    matches: matches ?? [],
    ...wishlistPurchasePrefill(entry.text, entry.notes),
  } : undefined

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Add Purchase" />

      {from_wishlist && !entry && (
        <div className="mx-auto max-w-lg px-4 pt-4">
          <Notice tone="warning">Could not load the Wishlist entry. You can still record the purchase manually.</Notice>
        </div>
      )}
      {matches === null ? (
        <div className="mx-auto max-w-lg px-4 pt-4">
          <Notice tone="danger" role="alert">Could not check existing items. Reload to try again.</Notice>
          <ButtonLink variant="secondary" href={ROUTES.home}>Back to Home</ButtonLink>
        </div>
      ) : (
        <Suspense>
          <PurchaseForm key={wishlist?.id} mode="create" lastStoreId={latestPurchase?.store_id ?? null} returnTo={from_wishlist ? ROUTES.home : returnTo} cancelHref={cancelHref} wishlist={wishlist} />
        </Suspense>
      )}
    </div>
  )
}
