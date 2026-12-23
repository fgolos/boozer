'use client'

import { useState, type ReactNode } from 'react'
import { formatEur, type RankedOffer, type SortMode } from '@/lib/scout/scoring'
import { formatVolume } from '@/lib/scout/normalize'
import { destination, fulfilmentLabel, fulfilmentNotes, linkLabels, sourceLine, stockLabel, timeAgo, type Tone } from '@/lib/scout-ui/offer-display'
import { purchaseComparison, type PurchaseReference } from '@/lib/scout-ui/purchase-match'

export type OfferCardData = { offer: RankedOffer; onlineOption?: RankedOffer }

type Props = {
  card: OfferCardData
  includeShipping: boolean
  /** The active sort metric is the emphasised price. */
  sort: SortMode
  sourceName: string
  /** When the source fetched its result; offers without their own timestamp use it. */
  fetchedAt?: string
  purchase: PurchaseReference | null
  /** The excluded word hiding this offer while hidden offers are revealed. */
  excludedWord?: string
  wishlistOpen: boolean
  onWishlist: () => void
  children?: ReactNode
}

const TONES: Record<Tone, string> = {
  gray: 'bg-gray-100 text-gray-600',
  green: 'bg-green-50 text-green-700',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-700',
  indigo: 'bg-indigo-50 text-indigo-700',
}

function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${TONES[tone]}`}>{children}</span>
}

function Thumbnail({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 bg-gray-50">
      {src && !failed ? (
        // Retailer images come from many hosts; a plain img avoids proxying them through Boozer.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-full w-full object-contain" />
      ) : (
        <span aria-hidden="true" className="text-2xl">🍾</span>
      )}
    </div>
  )
}

export default function OfferCard({ card, includeShipping, sort, sourceName, fetchedAt, purchase, excludedWord, wishlistOpen, onWishlist, children }: Props) {
  const { offer, onlineOption } = card
  const stock = stockLabel(offer)
  const link = destination(offer)
  const links = link ? linkLabels(link.kind, offer.storeName) : null
  const perL = includeShipping ? offer.effectivePerL : offer.shelfPerL
  const source = sourceLine(sourceName, offer.storeName, timeAgo(offer.updatedAt ?? fetchedAt))
  const comparison = purchase ? purchaseComparison(offer.price, purchase) : null
  const unit = offer.packCount > 1 ? 'pack' : 'bottle'
  const discounted = offer.regularPrice != null && offer.regularPrice > offer.price
  // The In store badge already says how a store offer is obtained; the line shows only extra terms.
  const fulfilment = [offer.fulfilment === 'store' ? null : fulfilmentLabel(offer, includeShipping), ...fulfilmentNotes(offer)]
    .filter((part): part is string => part != null)
  const priceClass = (active: boolean) => (active ? 'text-base font-bold text-gray-900' : 'text-xs font-medium text-gray-600')

  return (
    <article className={`rounded-xl border bg-white p-3 shadow-sm ${excludedWord ? 'border-dashed border-gray-300 opacity-75' : 'border-gray-200'}`}>
      {excludedWord && <p className="mb-2 text-xs text-gray-500">Hidden by “{excludedWord}”</p>}
      <div className="flex gap-3">
        <Thumbnail src={offer.imageUrl} />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold leading-snug text-gray-900 [overflow-wrap:anywhere]">{offer.title}</h3>
          <p className="mt-0.5 text-xs text-gray-600">
            {[formatVolume(offer.volumeL, offer.packCount), offer.abv != null ? `${offer.abv}%` : null, offer.storeName].filter(Boolean).join(' · ')}
          </p>
          {(discounted || offer.validUntil) && (
            <p className="mt-0.5 text-xs text-gray-600">
              {discounted && (
                <>
                  <span className="line-through">{formatEur(offer.regularPrice!)}</span>
                  {offer.discountPct != null && <span className="font-medium text-green-700"> −{offer.discountPct}%</span>}
                  {offer.validUntil && ' · '}
                </>
              )}
              {offer.validUntil && `until ${offer.validUntil.slice(0, 10)}`}
            </p>
          )}
        </div>
        <div className="shrink-0 text-right leading-tight whitespace-nowrap">
          <p className={priceClass(sort === 'total')}>{formatEur(offer.price)}</p>
          <p className="text-[11px] text-gray-500">per {unit}</p>
          <p className={`mt-1 ${priceClass(sort === 'perL')}`}>{perL != null ? `${formatEur(perL)}/L` : '€/L unknown'}</p>
          {includeShipping && offer.shipping > 0 && perL != null && <p className="text-[11px] text-gray-500">incl. delivery</p>}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {offer.shelfPriceEstimate && <Badge tone="amber">Estimated shelf price</Badge>}
        <Badge tone={offer.channel === 'online' ? 'indigo' : 'gray'}>{offer.channel === 'online' ? 'Online' : 'In store'}</Badge>
        <Badge tone={stock.tone}>{stock.text}</Badge>
      </div>

      {fulfilment.length > 0 && <p className="mt-1.5 text-xs text-gray-600">{fulfilment.join(' · ')}</p>}
      {onlineOption && (
        <p className="mt-0.5 text-xs text-gray-600">Also online: {fulfilmentLabel(onlineOption, includeShipping)}</p>
      )}

      {comparison && (
        <p className={`mt-1.5 text-xs font-medium ${comparison.tone === 'cheaper' ? 'text-green-700' : comparison.tone === 'dearer' ? 'text-amber-800' : 'text-gray-700'}`}>
          {comparison.text}
        </p>
      )}

      {/* Negative margins absorb the 44 px targets' inner spacing so the card padding looks even. */}
      <div className="-mr-2 -mb-3 mt-2 flex items-center justify-between gap-2 border-t border-gray-100">
        <p className="min-w-0 flex-1 py-1 text-[11px] leading-snug text-gray-400">{source}</p>
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={onWishlist}
            aria-expanded={wishlistOpen}
            aria-label={`Add ${offer.title} to Wishlist`}
            className="min-h-11 px-2 text-xs font-medium text-gray-600 hover:text-gray-900"
          >
            + Wishlist
          </button>
          {link && links && (
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={links.ariaLabel}
              className="flex min-h-11 items-center px-2 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
            >
              {links.text}
            </a>
          )}
        </div>
      </div>
      <div className="mt-3 empty:hidden">{children}</div>
    </article>
  )
}
