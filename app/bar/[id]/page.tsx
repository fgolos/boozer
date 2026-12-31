import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import ScoutLink from '@/components/ScoutLink'
import { Badge } from '@/components/ui/Badge'
import { ButtonLink } from '@/components/ui/Button'
import { PageContainer } from '@/components/ui/Surfaces'
import { BAR_BOTTLE_SELECT, purchaseLabel, type BarBottle } from '@/lib/bar'
import { ROUTES, route } from '@/lib/routes'
import { loginPath, safeNext } from '@/lib/auth-next'
import { isPurchaseId as isUuid } from '@/lib/mcp/purchase-links'
import { itemNameKey } from '@/lib/purchase-item'
import { loadWishlistEntries } from '@/lib/wishlist-server'
import { StatusBadge } from '../BarList'
import BottleForm from './BottleForm'
import WishlistButton from './WishlistButton'

export const metadata: Metadata = {
  title: 'Bottle',
}

function backLabel(href: string) {
  const path = href.split('?')[0]
  if (path === ROUTES.bar) return 'My Bar'
  if (path.startsWith(`${ROUTES.items}/`)) return 'Item'
  if (path.startsWith(ROUTES.purchases)) return 'Purchase'
  return path === ROUTES.home ? 'Home' : 'Back'
}

export default async function BottlePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ returnTo?: string }>
}) {
  const { id } = await params
  const { returnTo } = await searchParams
  const back = safeNext(returnTo, ROUTES.bar)
  const self = route.bottle(id, returnTo ? back : undefined)
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(loginPath(self))
  if (!isUuid(id)) notFound()

  const [{ data, error }, wishlist] = await Promise.all([
    db.from('bar_bottles').select(BAR_BOTTLE_SELECT).eq('id', id).maybeSingle(),
    loadWishlistEntries(db, user.id),
  ])
  if (error) throw new Error(`Could not load the bottle: ${error.message}`)
  if (!data) notFound()
  const bottle = data as BarBottle
  const { item, purchase } = bottle
  const listed = wishlist.success && wishlist.data.some((entry) => itemNameKey(entry.text) === itemNameKey(item.name))

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader back={(
        <ButtonLink href={back} replace variant="ghost" className="-ml-3">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 5-7 7 7 7" /></svg>
          {backLabel(back)}
        </ButtonLink>
      )} />
      <PageContainer className="space-y-4">
        <div className="space-y-2">
          <h1 className="wrap-anywhere text-xl font-bold">
            <Link href={route.itemDetail(item.id, self)} className="ui-focus rounded hover:underline">{item.name}</Link>
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            <StatusBadge status={bottle.status} />
            <Badge tone="brand" className="wrap-anywhere">{item.category}</Badge>
          </div>
          {purchase && (
            <p className="text-sm text-ink-muted">
              Purchase:{' '}
              <Link href={route.purchaseEdit(purchase.id, self)} className="ui-focus rounded font-medium text-brand-strong underline underline-offset-2">
                {purchaseLabel(purchase)}
              </Link>
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <ScoutLink href={route.scout(item.name, { returnTo: self })}
              className="ui-focus flex min-h-11 items-center justify-center rounded-xl bg-brand-soft px-2 text-center text-sm font-semibold text-brand-strong">
              Find prices
            </ScoutLink>
            <WishlistButton name={item.name} listed={listed} />
          </div>
        </div>
        <BottleForm key={bottle.updated_at} bottle={bottle} back={back} />
      </PageContainer>
    </div>
  )
}
