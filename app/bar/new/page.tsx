import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import { ROUTES, route } from '@/lib/routes'
import { loginPath, safeNext } from '@/lib/auth-next'
import { isPurchaseId as isUuid } from '@/lib/mcp/purchase-links'
import NewBottleForm from './NewBottleForm'

export const metadata: Metadata = {
  title: 'Add Bottle',
}

export default async function NewBottlePage({
  searchParams,
}: {
  searchParams: Promise<{ item_id?: string; purchase_id?: string; returnTo?: string }>
}) {
  const { item_id, purchase_id, returnTo } = await searchParams
  const itemId = isUuid(item_id) ? item_id : undefined
  const purchaseId = itemId && isUuid(purchase_id) ? purchase_id : undefined
  const safeReturnTo = returnTo ? safeNext(returnTo, ROUTES.bar) : undefined
  const user = await getUser()
  if (!user) redirect(loginPath(route.bottleNew({ itemId, purchaseId, returnTo: safeReturnTo })))

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Add Bottle" />
      <NewBottleForm itemId={itemId ?? null} purchaseId={purchaseId ?? null} returnTo={safeReturnTo ?? null} />
    </div>
  )
}
