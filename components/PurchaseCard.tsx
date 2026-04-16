import Link from 'next/link'
import type { Purchase } from '@/lib/types'
import { computePricePerLiter, formatPricePerLiter, formatPrice, formatDate } from '@/lib/types'
import ItemBadge from './ItemBadge'

type Props = {
  purchase: Purchase
}

export default function PurchaseCard({ purchase }: Props) {
  const ppl = computePricePerLiter(purchase.unit_price_eur, purchase.unit_volume_ml)

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/purchases/${purchase.id}/edit`}
          className="font-semibold text-gray-900 text-sm leading-snug hover:underline"
        >
          {purchase.raw_name}
        </Link>
        <span className="text-sm font-mono text-indigo-700 shrink-0">
          {formatPricePerLiter(ppl)}
        </span>
      </div>

      <div className="text-xs text-gray-500 mt-1 flex items-center gap-1.5 flex-wrap">
        <span>{formatPrice(purchase.unit_price_eur)}</span>
        {purchase.unit_volume_ml && (
          <>
            <span>·</span>
            <span>{purchase.unit_volume_ml} mL</span>
          </>
        )}
        <span>·</span>
        <span>qty {purchase.quantity}</span>
      </div>

      <div className="text-xs text-gray-400 mt-1 flex items-center gap-1.5 flex-wrap">
        {purchase.store ? (
          <Link
            href={`/stores/${purchase.store.id}`}
            className="text-indigo-500 hover:underline"
          >
            {purchase.store.name}
          </Link>
        ) : (
          <span>Unknown store</span>
        )}
        <span>·</span>
        <span>{formatDate(purchase.purchased_at)}</span>
      </div>

      {purchase.item && (
        <div className="mt-2">
          <ItemBadge item={purchase.item} />
        </div>
      )}
    </div>
  )
}
