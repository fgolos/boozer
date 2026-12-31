import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import HeaderAdd from '@/components/HeaderAdd'
import WishlistPanel from '@/components/WishlistPanel'
import { EmptyState } from '@/components/ui/States'
import { ButtonLink } from '@/components/ui/Button'
import { SectionHeader } from '@/components/ui/Surfaces'
import { formatDate, formatPrice } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'
import { loadWishlistEntries } from '@/lib/wishlist-server'
import { recentShoppingGroups, shoppingCutoff, type ShoppingGroup, type ShoppingPurchase } from '@/lib/recent-shopping'

export const metadata: Metadata = {
  title: 'Home',
}

const GROUPS = 5
const VISIBLE_LINES = 4

async function loadRecentShopping(db: ReturnType<typeof createClient>) {
  const purchases: ShoppingPurchase[] = []
  const pageSize = 50
  while (true) {
    const { data, error } = await db.from('purchases')
      .select('id, store_id, purchased_at, created_at, quantity, unit_price_eur, unit_volume_ml, legacy_name, store:stores(name), item:items(name)')
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id')
      .range(purchases.length, purchases.length + pageSize - 1)
      .overrideTypes<ShoppingPurchase[], { merge: false }>()
    if (error) throw new Error(`Could not load recent shopping: ${error.message}`)
    if (!data) throw new Error('Recent shopping query returned no data.')
    if (!data.length) break
    purchases.push(...data)
    // The API can cap a page mid-trip. Read through the entire fifth group's date.
    const cutoff = shoppingCutoff(purchases, GROUPS)
    if (cutoff && data[data.length - 1].purchased_at < cutoff) break
  }
  return recentShoppingGroups(purchases, GROUPS)
}

export default async function DashboardPage() {
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)

  const [wishlist, groups] = await Promise.all([
    loadWishlistEntries(db, user.id),
    loadRecentShopping(db),
  ])
  if (!wishlist.success) throw new Error(`Could not load wishlist: ${wishlist.error}`)
  const totalCents = groups.reduce((sum, group) => sum + group.totalCents, 0)

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Home" email={user.email} action={<HeaderAdd kind="purchase" />} />

      <main className="mx-auto max-w-2xl space-y-5 px-4 pt-4">
        <WishlistPanel entries={wishlist.data} />

        <section className="space-y-3">
          <SectionHeader
            title="Recent Shopping"
            action={<ButtonLink href={ROUTES.purchases} variant="ghost">All purchases</ButtonLink>}
          />
          {groups.length === 0 ? (
            <EmptyState
              title="No purchases yet"
              description="Start tracking your purchases."
              action={<ButtonLink href={route.purchaseNew(ROUTES.home)}>Add purchase</ButtonLink>}
            />
          ) : (
            <>
              <p className="flex items-baseline justify-between gap-3 text-sm text-ink-muted">
                <span>{groups.length === 1 ? 'Last shopping trip' : `Last ${groups.length} shopping trips`}</span>
                <span className="text-base font-semibold text-ink tabular-nums">{formatPrice(totalCents / 100)}</span>
              </p>
              <ul className="space-y-3">
                {groups.map((group) => <ShoppingGroupCard key={group.key} group={group} />)}
              </ul>
            </>
          )}
        </section>
      </main>

      <BottomNav />
    </div>
  )
}

function ShoppingGroupCard({ group }: { group: ShoppingGroup }) {
  const visible = group.purchases.length > VISIBLE_LINES + 1 ? group.purchases.slice(0, VISIBLE_LINES) : group.purchases
  const hidden = group.purchases.slice(visible.length)
  const count = group.purchases.length
  return (
    <li className="rounded-xl border border-line bg-surface">
      <div className="flex items-center justify-between gap-3 px-4 pt-1">
        <Link
          href={route.storeDetail(group.storeId, ROUTES.home)}
          className="ui-focus inline-flex min-h-11 min-w-0 items-center rounded font-semibold text-ink wrap-anywhere hover:underline"
        >
          {group.storeName}
        </Link>
        <span className="shrink-0 font-semibold text-ink tabular-nums">{formatPrice(group.totalCents / 100)}</span>
      </div>
      <p className="-mt-1 px-4 pb-1 text-sm text-ink-muted">
        {formatDate(group.purchasedAt)} · {count} {count === 1 ? 'item' : 'items'}
      </p>
      <ShoppingLines purchases={visible} />
      {hidden.length > 0 && (
        <details className="group border-t border-line">
          <summary className="ui-focus flex min-h-11 cursor-pointer list-none items-center px-4 text-sm font-semibold text-brand-strong [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Show {hidden.length} more</span>
            <span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <ShoppingLines purchases={hidden} />
        </details>
      )}
    </li>
  )
}

function ShoppingLines({ purchases }: { purchases: ShoppingPurchase[] }) {
  return (
    <ul className="divide-y divide-line border-t border-line">
      {purchases.map((purchase) => (
        <li key={purchase.id}>
          <Link
            href={route.purchaseEdit(purchase.id, ROUTES.home)}
            className="ui-focus flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm hover:bg-canvas"
          >
            <span className="min-w-0 text-ink wrap-anywhere">{purchase.item?.name ?? purchase.legacy_name ?? '(unnamed)'}</span>
            <span className="shrink-0 text-ink-muted tabular-nums">
              {purchase.quantity}{purchase.unit_volume_ml ? ` × ${purchase.unit_volume_ml} mL` : ''}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
