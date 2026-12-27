import Link from 'next/link'
import type { Purchase } from '@/lib/types'
import { getPurchaseDisplayName } from '@/lib/types'
import { route } from '@/lib/routes'
import PurchaseCardView, { AnchorLink, type CardLinkProps } from '@/lib/mcp/shared/purchase-card-view'

type Props = { purchase: Purchase; context?: 'default' | 'store' | 'item'; returnTo?: string; pplColor?: string }
function PwaLink(p: CardLinkProps) {
  return p.external ? <AnchorLink {...p}/> : <Link href={p.href} className={p.className} aria-label={p['aria-label']}>{p.children}</Link>
}
export default function PurchaseCard({purchase,context='default',returnTo,pplColor}: Props) {
  return <PurchaseCardView
    name={getPurchaseDisplayName(purchase)} category={purchase.item?.category}
    storeName={purchase.store?.name}
    itemHref={purchase.item ? route.itemDetail(purchase.item.id, returnTo) : undefined}
    storeHref={purchase.store ? route.storeDetail(purchase.store.id, returnTo) : undefined}
    purchaseHref={route.purchaseEdit(purchase.id,returnTo)}
    purchasedAt={purchase.purchased_at} quantity={purchase.quantity}
    volumeMl={purchase.unit_volume_ml} unitPrice={purchase.unit_price_eur}
    productUrl={purchase.product_url} notes={purchase.notes} context={context}
    pplColor={pplColor} LinkComponent={PwaLink}/>
}
