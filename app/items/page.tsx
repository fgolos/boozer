import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import HeaderAdd from '@/components/HeaderAdd'
import ItemsList from './ItemsList'
import type { Item } from '@/lib/types'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Items',
}

export default async function ItemsPage() {
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)

  const [{ data: items, error: itemError }, { data: purchases, error: purchaseError }] = await Promise.all([
    db
      .from('items')
      .select('*')
      .order('name'),
    db
      .from('purchases')
      .select('item_id, purchased_at, quantity, unit_price_eur'),
  ])
  if (itemError || purchaseError) throw new Error('Could not load items', { cause: itemError ?? purchaseError })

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


  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Catalog" email={user.email} action={<HeaderAdd kind="item" />} />

      <ItemsList items={itemsWithCounts} />

      <BottomNav />
    </div>
  )
}
