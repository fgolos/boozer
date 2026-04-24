import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import StoresList from './StoresList'
import type { SpendPurchase, Store } from '@/lib/types'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Store Directory',
}

export default async function StoresPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)

  const [{ data: stores }, { data: purchases }] = await Promise.all([
    supabase
      .from('stores')
      .select('*')
      .order('name'),
    supabase
      .from('purchases')
      .select('store_id, purchased_at, quantity, unit_price_eur'),
  ])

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

  const storePurchases = (purchases ?? []) as Array<SpendPurchase & { store_id: string | null }>

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Store Directory" />

      <StoresList stores={storesWithCounts} purchases={storePurchases} />

      <BottomNav />
    </div>
  )
}
