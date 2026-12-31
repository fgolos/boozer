import Link from 'next/link'
import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import ScoutLink from '@/components/ScoutLink'
import PurchaseForm from '@/app/purchases/_components/PurchaseForm'
import { ROUTES, route } from '@/lib/routes'
import { loginPath, safeNext } from '@/lib/auth-next'
import { isPurchaseId } from '@/lib/mcp/purchase-links'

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
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(loginPath(route.purchaseEdit(id, safeReturnTo)))
  if (!isPurchaseId(id)) notFound()

  const { data: purchase } = await db
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .eq('id', id)
    .eq('user_id', user.id)
    .single()

  if (!purchase) notFound()

  const itemName: string | undefined = purchase.item?.name
  const scoutQuery = itemName
    ? [itemName, purchase.unit_volume_ml ? `${purchase.unit_volume_ml} ml` : null].filter(Boolean).join(' ')
    : null
  const [{ data: latestPurchase }, { count: linkedBottles }] = await Promise.all([
    db
      .from('purchases')
      .select('store_id')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    db.from('bar_bottles').select('id', { count: 'exact', head: true }).eq('purchase_id', id),
  ])
  const linked = linkedBottles ?? 0
  const self = route.purchaseEdit(id, safeReturnTo)

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Edit Purchase" />

      {scoutQuery && (
        <div className="max-w-lg mx-auto px-4 pt-3">
          <ScoutLink
            href={route.scout(scoutQuery, { returnTo: self })}
            className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50 px-4 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
          >
            <span className="truncate">Find current offers in Scout</span>
            <span aria-hidden="true">→</span>
          </ScoutLink>
        </div>
      )}

      {purchase.item_id && (
        <div className="max-w-lg mx-auto px-4 pt-3">
          <div className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 text-sm text-ink-muted">
            <span>My Bar: {linked} of {purchase.quantity} bottle{purchase.quantity === 1 ? '' : 's'} linked</span>
            {linked < purchase.quantity && (
              <Link href={route.bottleNew({ itemId: purchase.item_id, purchaseId: id, returnTo: self })}
                className="ui-focus -mr-2 flex min-h-11 items-center rounded-lg px-2 font-semibold text-brand-strong">
                Add to My Bar
              </Link>
            )}
          </div>
        </div>
      )}

      <PurchaseForm
        mode="edit"
        purchase={purchase}
        linkedBottles={linked}
        lastStoreId={latestPurchase?.store_id ?? null}
        returnTo={safeReturnTo ?? null}
        cancelHref={cancelHref}
      />
    </div>
  )
}
