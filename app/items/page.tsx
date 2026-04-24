import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import ItemsList from './ItemsList'
import type { Item, SpendPurchase } from '@/lib/types'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Item Catalog',
}

export default async function ItemsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)

  const [{ data: items }, { data: purchases }] = await Promise.all([
    supabase
      .from('items')
      .select('*')
      .order('name'),
    supabase
      .from('purchases')
      .select('item_id, purchased_at, quantity, unit_price_eur'),
  ])

  const purchaseCountByItemId = new Map<string, number>()
  for (const purchase of purchases ?? []) {
    if (!purchase.item_id) continue
    const prev = purchaseCountByItemId.get(purchase.item_id) ?? 0
    purchaseCountByItemId.set(purchase.item_id, prev + 1)
  }

  const itemsWithCounts: Array<Item & { purchase_count: number }> = (items ?? []).map((item) => ({
    ...item,
    purchase_count: purchaseCountByItemId.get(item.id) ?? 0,
  }))
    .sort((a, b) => {
      const aHasPurchases = a.purchase_count > 0
      const bHasPurchases = b.purchase_count > 0

      if (aHasPurchases !== bHasPurchases) {
        return aHasPurchases ? -1 : 1
      }

      if (a.purchase_count !== b.purchase_count) {
        return b.purchase_count - a.purchase_count
      }

      return a.name.localeCompare(b.name)
    })

  const itemPurchases = (purchases ?? []) as Array<SpendPurchase & { item_id: string | null }>

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Item Catalog" />

      <ItemsList items={itemsWithCounts} purchases={itemPurchases} />

      <BottomNav />
    </div>
  )
}
