import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import HeaderAdd from '@/components/HeaderAdd'
import StoresList from './StoresList'
import type { Store } from '@/lib/types'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Stores',
}

export default async function StoresPage() {
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)

  const [{ data: stores, error: storeError }, { data: purchases, error: purchaseError }] = await Promise.all([
    db
      .from('stores')
      .select('*')
      .order('name'),
    db
      .from('purchases')
      .select('store_id, purchased_at, quantity, unit_price_eur'),
  ])
  if (storeError || purchaseError) throw new Error('Could not load stores', { cause: storeError ?? purchaseError })

  const purchaseCountByStoreId = new Map<string, number>()
  for (const purchase of purchases ?? []) {
    if (!purchase.store_id) continue
    const prev = purchaseCountByStoreId.get(purchase.store_id) ?? 0
    purchaseCountByStoreId.set(purchase.store_id, prev + 1)
  }

  const storesWithCounts: Array<Store & { purchase_count: number }> = (stores ?? []).map((store) => ({
    ...store,
    purchase_count: purchaseCountByStoreId.get(store.id) ?? 0,
  }))


  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Catalog" email={user.email} action={<HeaderAdd kind="store" />} />

      <StoresList stores={storesWithCounts} />

      <BottomNav />
    </div>
  )
}
