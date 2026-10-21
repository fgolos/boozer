import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import CancelLink from '@/components/CancelLink'
import PurchaseForm from '@/app/purchases/_components/PurchaseForm'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Edit Purchase',
}

export default async function EditPurchasePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ returnTo?: string }>
}) {
  const { id } = await params
  const { returnTo } = await searchParams
  const cancelHref = returnTo ?? ROUTES.purchases
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)

  const { data: purchase } = await supabase
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .eq('id', id)
    .single()

  const { data: latestPurchase } = await supabase
    .from('purchases')
    .select('store_id')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!purchase) notFound()

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Edit Purchase" leadingAction={<CancelLink href={cancelHref} />} />

      <PurchaseForm
        mode="edit"
        purchase={purchase}
        lastStoreId={latestPurchase?.store_id ?? null}
        returnTo={returnTo ?? null}
      />
    </div>
  )
}
