import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import CancelLink from '@/components/CancelLink'
import PurchaseForm from '@/app/purchases/_components/PurchaseForm'
import { ROUTES, route } from '@/lib/routes'
import { loginPath, safeNext } from '@/lib/auth-next'
import { isPurchaseId } from '@/supabase/functions/boozer-mcp/purchase-links'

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
  const safeReturnTo = returnTo ? safeNext(returnTo, ROUTES.purchases) : undefined
  const cancelHref = safeReturnTo ?? ROUTES.purchases
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(loginPath(route.purchaseEdit(id, safeReturnTo)))
  if (!isPurchaseId(id)) notFound()

  const { data: purchase } = await supabase
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .eq('id', id)
    .eq('user_id', user.id)
    .single()

  if (!purchase) notFound()

  const { data: latestPurchase } = await supabase
    .from('purchases')
    .select('store_id')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Edit Purchase" leadingAction={<CancelLink href={cancelHref} />} />

      <PurchaseForm
        mode="edit"
        purchase={purchase}
        lastStoreId={latestPurchase?.store_id ?? null}
        returnTo={safeReturnTo ?? null}
      />
    </div>
  )
}
