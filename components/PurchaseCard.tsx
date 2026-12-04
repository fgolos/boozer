import Link from 'next/link'
import CopyPurchaseLink from '@/components/CopyPurchaseLink'
import LinkifiedText from '@/components/LinkifiedText'
import type { Purchase } from '@/lib/types'
import { computePricePerLiter, formatPricePerLiter, formatPrice, formatDate, getPurchaseDisplayName, getProductUrlLink } from '@/lib/types'
import { route } from '@/lib/routes'

type Props = {
  purchase: Purchase
  context?: 'default' | 'store' | 'item'
  returnTo?: string
  pplColor?: string
}

export default function PurchaseCard({ purchase, context = 'default', returnTo, pplColor }: Props) {
  const ppl = computePricePerLiter(purchase.unit_price_eur, purchase.unit_volume_ml)
  const productUrlLink = getProductUrlLink(purchase.product_url)
  const itemCategory = purchase.item?.category ?? null
  const showCategory = context !== 'item' && !!itemCategory
  const showStore = context !== 'store'
  const purchaseName = getPurchaseDisplayName(purchase)

  return (
    <div className="bg-white rounded-xl border border-gray-200 px-3 py-2 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 text-sm leading-snug">
          {purchase.item ? (
            <Link
              href={route.itemDetail(purchase.item.id, returnTo)}
              className="font-semibold text-indigo-600 hover:underline"
            >
              {purchaseName}
            </Link>
          ) : (
            <span className="font-semibold text-gray-900">{purchaseName}</span>
          )}
          {showCategory ? (
            <span className="text-gray-500">{' · '}{itemCategory}</span>
          ) : null}
        </div>
        <span className="text-sm font-mono font-semibold shrink-0" style={{ color: pplColor ?? '#111827' }}>
          {formatPricePerLiter(ppl)}
        </span>
      </div>

      <div className="text-xs text-gray-400 mt-1 flex items-center gap-1.5 flex-wrap">
        {showStore ? (
          purchase.store ? (
            <Link
              href={route.storeDetail(purchase.store.id, returnTo)}
              className="text-indigo-500 hover:underline"
            >
              {purchase.store.name}
            </Link>
          ) : (
            <span>Unknown store</span>
          )
        ) : (
          <span>At this store</span>
        )}
        <span>·</span>
        <Link
          href={route.purchaseEdit(purchase.id, returnTo)}
          className="text-indigo-500 hover:underline"
        >
          {formatDate(purchase.purchased_at)}
        </Link>
        <CopyPurchaseLink id={purchase.id} />
        {productUrlLink ? (
          <>
            <span>·</span>
            <a
              href={productUrlLink.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-500 hover:underline"
            >
              {productUrlLink.label}
            </a>
          </>
        ) : null}
      </div>

      <div className="text-xs text-gray-500 mt-1 flex items-center gap-1.5 flex-wrap">
        {purchase.unit_volume_ml != null && (
          <>
            <span>{purchase.unit_volume_ml} mL</span>
            <span>·</span>
          </>
        )}
        <span>{formatPrice(purchase.unit_price_eur)}</span>
        <span>·</span>
        <span>qty {purchase.quantity}</span>
      </div>

      {purchase.notes ? (
        <div className="text-xs italic text-gray-400 mt-1">
          <LinkifiedText text={purchase.notes} linkClassName="hover:underline" />
        </div>
      ) : null}
    </div>
  )
}
