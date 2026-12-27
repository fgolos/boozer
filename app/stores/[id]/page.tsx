import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import StoreDetailHeader from './StoreDetailHeader'
import CatalogDetail, { detailLinks, type DetailParams } from '@/components/CatalogDetail'
import { formatPurchaseCount } from '@/lib/format'
import StorePurchasesSearchList from './StorePurchasesSearchList'
import { ROUTES, route } from '@/lib/routes'

export async function generateMetadata({ searchParams }: { searchParams: Promise<DetailParams> }): Promise<Metadata> {
  return { title: (await searchParams).edit === '1' ? 'Edit Store' : 'Store' }
}

export default async function StoreDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<DetailParams>
}) {
  const { id } = await params
  const query = await searchParams
  const links = detailLinks(route.storeDetail(id), query, ROUTES.stores)
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)

  const [{ data: store }, { data: purchases }] = await Promise.all([
    db.from('stores').select('*').eq('id', id).single(),
    db
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .eq('store_id', id)
      .order('purchased_at', { ascending: false })
      .order('created_at', { ascending: false }),
  ])

  if (!store) notFound()

  if (query.edit === '1') return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Edit Store" />
      <StoreDetailHeader store={store} returnTo={links.read} />
    </div>
  )

  return (
    <CatalogDetail name={store.name} links={links} summary={<>
      <p className="text-sm text-ink-muted">{formatPurchaseCount(purchases?.length ?? 0)}</p>
      {store.geo_lat != null && store.geo_lng != null && (
        <a className="ui-focus inline-flex min-h-11 items-center text-sm font-semibold text-brand-strong"
          href={`https://www.google.com/maps/search/?api=1&query=${store.geo_lat},${store.geo_lng}`} target="_blank" rel="noopener noreferrer">
          Open in Maps ↗
        </a>
      )}
    </>}>
      <StorePurchasesSearchList storeId={id} initialPurchases={purchases ?? []} />
    </CatalogDetail>
  )
}
