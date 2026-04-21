import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import ItemDetailHeader from './ItemDetailHeader'
import { Suspense } from 'react'
import ItemPurchasesSearchList from './ItemPurchasesSearchList'

export const metadata: Metadata = {
  title: 'Item Details',
}

export default async function ItemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: item }, { data: purchases }] = await Promise.all([
    supabase.from('items').select('*').eq('id', id).single(),
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .eq('item_id', id)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false }),
  ])

  if (!item) notFound()

  return (
    <div className="min-h-screen pb-24">
      <PageHeader title="Item Details" backHref="/items" backLabel="Items" hideSignOut={true} />

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        <ItemDetailHeader item={item} />

        <Suspense>
          <ItemPurchasesSearchList
            itemId={id}
            itemName={item.name}
            initialPurchases={purchases ?? []}
          />
        </Suspense>
      </main>

      <BottomNav />
    </div>
  )
}
