import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import ItemDetailHeader from './ItemDetailHeader'
import CatalogDetail, { detailLinks, type DetailParams } from '@/components/CatalogDetail'
import ScoutLink from '@/components/ScoutLink'
import { Badge } from '@/components/ui/Badge'
import { formatPurchaseCount } from '@/lib/format'
import { buildItemPplRanges, formatPricePerLiter, getProductUrlLink } from '@/lib/types'
import ItemPurchasesSearchList from './ItemPurchasesSearchList'
import ItemBar from './ItemBar'
import { loadBarBottles } from '@/lib/bar-server'
import { isPurchaseId as isUuid } from '@/lib/mcp/purchase-links'
import { ROUTES, route } from '@/lib/routes'

export async function generateMetadata({ searchParams }: { searchParams: Promise<DetailParams> }): Promise<Metadata> {
  return { title: (await searchParams).edit === '1' ? 'Edit Item' : 'Item' }
}

export default async function ItemDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<DetailParams>
}) {
  const { id } = await params
  const query = await searchParams
  const links = detailLinks(route.itemDetail(id), query, ROUTES.items)
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)
  if (!isUuid(id)) notFound()

  const [{ data: item }, { data: purchases }, bottles] = await Promise.all([
    db.from('items').select('*').eq('id', id).single(),
    db
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .eq('item_id', id)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false }),
    loadBarBottles(db, id),
  ])

  if (!item) notFound()

  if (query.edit === '1') return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Edit Item" />
      <ItemDetailHeader item={item} returnTo={links.read} />
    </div>
  )

  const range = buildItemPplRanges(purchases ?? [])[id]
  const manufacturer = getProductUrlLink(item.manufacturer_url)
  const diffords = getProductUrlLink(item.diffords_url)
  return (
    <CatalogDetail name={item.name} links={links} summary={<>
      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
        <Badge tone="brand" className="wrap-anywhere">{item.category}</Badge>
        {formatPurchaseCount(purchases?.length ?? 0)}
        {range && <span>{formatPricePerLiter(range.min)}{range.min !== range.max && ` – ${formatPricePerLiter(range.max)}`}</span>}
      </div>
      {(manufacturer || diffords) && (
        <div className="flex flex-wrap gap-4 text-sm font-medium text-brand-strong">
          {manufacturer && <a className="ui-focus underline" href={manufacturer.href} target="_blank" rel="noopener noreferrer">Manufacturer ↗</a>}
          {diffords && <a className="ui-focus underline" href={diffords.href} target="_blank" rel="noopener noreferrer">Difford&apos;s Guide ↗</a>}
        </div>
      )}
      <ScoutLink href={route.scout(item.name, { returnTo: links.read })}
        className="ui-focus flex min-h-11 items-center justify-center rounded-xl bg-brand-soft px-2 text-center text-sm font-semibold text-brand-strong">
        Find current offers in Scout
      </ScoutLink>
    </>}>
      <ItemBar itemId={id} bottles={bottles} returnTo={links.read} />
      <ItemPurchasesSearchList itemId={id} initialPurchases={purchases ?? []} />
    </CatalogDetail>
  )
}
