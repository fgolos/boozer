import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import CancelLink from '@/components/CancelLink'
import { Suspense } from 'react'
import PurchaseForm from '@/app/purchases/_components/PurchaseForm'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Add Purchase',
}

export default async function NewPurchasePage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string; from_wishlist?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)

  const { returnTo, from_wishlist } = await searchParams
  const cancelHref = returnTo ?? (from_wishlist ? ROUTES.home : ROUTES.purchases)

  const { data: latestPurchase } = await supabase
    .from('purchases')
    .select('store_id')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Add Purchase" leadingAction={<CancelLink href={cancelHref} />} />

      <Suspense>
        <PurchaseForm mode="create" lastStoreId={latestPurchase?.store_id ?? null} returnTo={returnTo ?? null} />
      </Suspense>
    </div>
  )
}
