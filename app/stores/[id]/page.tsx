import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import StoreDetailHeader from './StoreDetailHeader'
import { Suspense } from 'react'
import StorePurchasesSearchList from './StorePurchasesSearchList'

export const metadata: Metadata = {
  title: 'Store Details',
}

export default async function StoreDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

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
    <div className="min-h-screen pb-24">
      <PageHeader title="Store Details" backHref="/stores" backLabel="Stores" hideSignOut={true} />

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        <StoreDetailHeader store={store} />

        <Suspense>
          <StorePurchasesSearchList
            storeId={id}
            initialPurchases={purchases ?? []}
            addPurchaseHref={`/purchases/new?store_id=${id}`}
          />
        </Suspense>
      </main>

      <BottomNav />
    </div>
  )
}
