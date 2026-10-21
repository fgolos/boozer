import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import CancelLink from '@/components/CancelLink'
import BottomNav from '@/components/BottomNav'
import StoreDetailHeader from './StoreDetailHeader'
import { Suspense } from 'react'
import StorePurchasesSearchList from './StorePurchasesSearchList'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Edit Store',
}

export default async function StoreDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ returnTo?: string }>
}) {
  const { id } = await params
  const { returnTo } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)

  const [{ data: store }, { data: purchases }] = await Promise.all([
    supabase.from('stores').select('*').eq('id', id).single(),
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .eq('store_id', id)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false }),
  ])

  if (!store) notFound()

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Edit Store" leadingAction={<CancelLink href={returnTo ?? ROUTES.stores} />} />

      <StoreDetailHeader store={store} returnTo={returnTo ?? null} />

      <div className="max-w-lg mx-auto px-4">
        <Suspense>
          <StorePurchasesSearchList
            storeId={id}
            initialPurchases={purchases ?? []}
          />
        </Suspense>
      </div>

      <BottomNav />
    </div>
  )
}
