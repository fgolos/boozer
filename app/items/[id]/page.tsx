import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import CancelLink from '@/components/CancelLink'
import BottomNav from '@/components/BottomNav'
import ItemDetailHeader from './ItemDetailHeader'
import { Suspense } from 'react'
import ItemPurchasesSearchList from './ItemPurchasesSearchList'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Edit Item',
}

export default async function ItemDetailPage({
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
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Edit Item" leadingAction={<CancelLink href={returnTo ?? ROUTES.items} />} />

      <ItemDetailHeader item={item} returnTo={returnTo ?? null} />

      <div className="max-w-lg mx-auto px-4">
        <Suspense>
          <ItemPurchasesSearchList
            itemId={id}
            initialPurchases={purchases ?? []}
          />
        </Suspense>
      </div>

      <BottomNav />
    </div>
  )
}
