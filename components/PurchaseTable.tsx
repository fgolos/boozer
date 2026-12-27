'use client'

import { useState } from 'react'
import Link from 'next/link'
import LinkifiedText from '@/components/LinkifiedText'
import type { Purchase } from '@/lib/types'
import { computePricePerLiter, formatDate, formatPrice, getPurchaseDisplayName } from '@/lib/types'
import { PurchasePricePerLiter } from '@/lib/mcp/shared/purchase-card-view'
import { route } from '@/lib/routes'

type PurchaseContext = 'default' | 'store' | 'item'

export type PurchaseTableSortKey =
  | 'date'
  | 'item'
  | 'category'
  | 'store'
  | 'volume'
  | 'price'
  | 'quantity'
  | 'pricePerLiter'

export type PurchaseTableSortDir = 'asc' | 'desc'

type Props = {
  purchases: Purchase[]
  context?: PurchaseContext
  sortKey: PurchaseTableSortKey | null
  sortDir: PurchaseTableSortDir
  onSort: (key: PurchaseTableSortKey) => void
  returnTo?: string
  pplColorsById: Readonly<Partial<Record<string, string>>>
}

const NOTES_PREVIEW_LENGTH = 60

function getSortIndicator(
  activeKey: PurchaseTableSortKey | null,
  activeDir: PurchaseTableSortDir,
  key: PurchaseTableSortKey
): string {
  if (activeKey !== key) {
    return '↕'
  }
  return activeDir === 'asc' ? '▲' : '▼'
}

export default function PurchaseTable({
  purchases,
  context = 'default',
  sortKey,
  sortDir,
  onSort,
  returnTo,
  pplColorsById,
}: Props) {
  const [expandedNotesIds, setExpandedNotesIds] = useState<Set<string>>(new Set())

  const showItem = context !== 'item'
  const showCategory = context !== 'item'
  const showStore = context !== 'store'

  const toggleNotes = (purchaseId: string) => {
    setExpandedNotesIds((current) => {
      const next = new Set(current)
      if (next.has(purchaseId)) {
        next.delete(purchaseId)
      } else {
        next.add(purchaseId)
      }
      return next
    })
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-600 uppercase tracking-wide">
            <tr>
              <th className="px-3 py-2 text-left">
                <button type="button" onClick={() => onSort('date')} className="inline-flex items-center gap-1 font-semibold">
                  Date
                  <span aria-hidden="true" className="text-[10px] text-gray-500">{getSortIndicator(sortKey, sortDir, 'date')}</span>
                </button>
              </th>
              {showItem ? (
                <th className="px-3 py-2 text-left">
                  <button type="button" onClick={() => onSort('item')} className="inline-flex items-center gap-1 font-semibold">
                    Item
                    <span aria-hidden="true" className="text-[10px] text-gray-500">{getSortIndicator(sortKey, sortDir, 'item')}</span>
                  </button>
                </th>
              ) : null}
              {showCategory ? (
                <th className="px-3 py-2 text-left">
                  <button type="button" onClick={() => onSort('category')} className="inline-flex items-center gap-1 font-semibold">
                    Category
                    <span aria-hidden="true" className="text-[10px] text-gray-500">{getSortIndicator(sortKey, sortDir, 'category')}</span>
                  </button>
                </th>
              ) : null}
              {showStore ? (
                <th className="px-3 py-2 text-left">
                  <button type="button" onClick={() => onSort('store')} className="inline-flex items-center gap-1 font-semibold">
                    Store
                    <span aria-hidden="true" className="text-[10px] text-gray-500">{getSortIndicator(sortKey, sortDir, 'store')}</span>
                  </button>
                </th>
              ) : null}
              <th className="px-3 py-2 text-right">
                <button type="button" onClick={() => onSort('volume')} className="inline-flex items-center gap-1 font-semibold">
                  mL
                  <span aria-hidden="true" className="text-[10px] text-gray-500">{getSortIndicator(sortKey, sortDir, 'volume')}</span>
                </button>
              </th>
              <th className="px-3 py-2 text-right">
                <button type="button" onClick={() => onSort('price')} className="inline-flex items-center gap-1 font-semibold">
                  Price
                  <span aria-hidden="true" className="text-[10px] text-gray-500">{getSortIndicator(sortKey, sortDir, 'price')}</span>
                </button>
              </th>
              <th className="px-3 py-2 text-right">
                <button type="button" onClick={() => onSort('quantity')} className="inline-flex items-center gap-1 font-semibold">
                  Qty
                  <span aria-hidden="true" className="text-[10px] text-gray-500">{getSortIndicator(sortKey, sortDir, 'quantity')}</span>
                </button>
              </th>
              <th className="px-3 py-2 text-right">
                <button type="button" onClick={() => onSort('pricePerLiter')} className="inline-flex items-center gap-1 font-semibold">
                  €/L
                  <span aria-hidden="true" className="text-[10px] text-gray-500">{getSortIndicator(sortKey, sortDir, 'pricePerLiter')}</span>
                </button>
              </th>
              <th className="px-3 py-2 text-left normal-case tracking-normal">Notes</th>
            </tr>
          </thead>

          <tbody>
            {purchases.map((purchase) => {
              const pricePerLiter = computePricePerLiter(purchase.unit_price_eur, purchase.unit_volume_ml)
              const notes = purchase.notes?.trim() ?? ''
              const hasNotes = notes.length > 0
              const isExpanded = expandedNotesIds.has(purchase.id)
              const preview = hasNotes && notes.length > NOTES_PREVIEW_LENGTH
                ? `${notes.slice(0, NOTES_PREVIEW_LENGTH)}...`
                : notes

              return (
                <tr key={purchase.id} className="border-b border-gray-100 last:border-b-0 hover:bg-gray-50 align-top">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link href={route.purchaseEdit(purchase.id, returnTo)} className="text-indigo-600 hover:underline">
                      {formatDate(purchase.purchased_at)}
                    </Link>
                  </td>
                  {showItem ? (
                    <td className="px-3 py-2">
                      {purchase.item ? (
                        <Link href={route.itemDetail(purchase.item.id, returnTo)} className="text-indigo-600 hover:underline">
                          {getPurchaseDisplayName(purchase)}
                        </Link>
                      ) : (
                        <span className="text-gray-900">{getPurchaseDisplayName(purchase)}</span>
                      )}
                    </td>
                  ) : null}
                  {showCategory ? (
                    <td className="px-3 py-2 text-gray-600">{purchase.item?.category ?? '—'}</td>
                  ) : null}
                  {showStore ? (
                    <td className="px-3 py-2 text-gray-600">
                      {purchase.store ? (
                        <Link href={route.storeDetail(purchase.store.id, returnTo)} className="text-indigo-600 hover:underline">
                          {purchase.store.name}
                        </Link>
                      ) : (
                        'Unknown store'
                      )}
                    </td>
                  ) : null}
                  <td className="px-3 py-2 text-right text-gray-700 whitespace-nowrap">{purchase.unit_volume_ml ?? '—'}</td>
                  <td className="px-3 py-2 text-right text-gray-700 whitespace-nowrap">{formatPrice(purchase.unit_price_eur)}</td>
                  <td className="px-3 py-2 text-right text-gray-700 whitespace-nowrap">{purchase.quantity}</td>
                  <td className="px-3 py-2 text-right">
                    <PurchasePricePerLiter value={pricePerLiter} pplColor={pplColorsById[purchase.id]} markerLast />
                  </td>
                  <td className="px-3 py-2 text-gray-600 max-w-[320px]">
                    {!hasNotes ? (
                      ''
                    ) : notes.length <= NOTES_PREVIEW_LENGTH ? (
                      <span className="break-words">{notes}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleNotes(purchase.id)}
                        className="text-left w-full text-gray-600 hover:text-gray-900"
                      >
                        {isExpanded ? (
                          <span className="block break-words">
                            <LinkifiedText text={notes} linkClassName="text-indigo-600 hover:underline" />
                            <span className="ml-1 text-xs text-indigo-600">Show less</span>
                          </span>
                        ) : (
                          <span className="block break-words">
                            {preview}
                            <span className="ml-1 text-xs text-indigo-600">Show more</span>
                          </span>
                        )}
                      </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
