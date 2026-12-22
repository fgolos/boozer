'use client'

import { useState, type ReactNode } from 'react'
import { formatEur, type RankedOffer } from '@/lib/scout/scoring'
import { formatVolume } from '@/lib/scout/normalize'
import { destination, fulfilmentLabel, fulfilmentNotes, stockLabel, timeAgo, type Tone } from '@/lib/scout-ui/offer-display'
import { purchaseComparison, type PurchaseReference } from '@/lib/scout-ui/purchase-match'

export type OfferCardData = { offer: RankedOffer; onlineOption?: RankedOffer }

type Props = {
  card: OfferCardData
  includeShipping: boolean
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

const LINK_TEXT = { product: 'View at', search: 'Search results at', website: 'Website of' } as const

export default function OfferCard({ card, includeShipping, sourceName, fetchedAt, purchase, excludedWord, wishlistOpen, onWishlist, children }: Props) {
  const { offer, onlineOption } = card
  const stock = stockLabel(offer)
  const link = destination(offer)
  const perL = includeShipping ? offer.effectivePerL : offer.shelfPerL
  const notes = fulfilmentNotes(offer)
  const seen = timeAgo(offer.updatedAt ?? fetchedAt)
  const comparison = purchase ? purchaseComparison(offer.price, purchase) : null
  const unit = offer.packCount > 1 ? 'pack' : 'bottle'

  return (
    <article className={`rounded-xl border bg-white p-3 shadow-sm ${excludedWord ? 'border-dashed border-gray-300 opacity-75' : 'border-gray-200'}`}>
      {excludedWord && <p className="mb-2 text-xs text-gray-500">Hidden by “{excludedWord}”</p>}
      <div className="flex gap-3">
        <Thumbnail src={offer.imageUrl} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="min-w-0 text-sm font-semibold leading-snug text-gray-900 [overflow-wrap:anywhere]">{offer.title}</h3>
            <div className="shrink-0 text-right">
              <p className="text-base font-bold leading-tight text-gray-900">{formatEur(offer.price)}</p>
              <p className="text-[11px] text-gray-500">per {unit}</p>
            </div>
          </div>
          <p className="mt-0.5 text-xs text-gray-600">
            {[formatVolume(offer.volumeL, offer.packCount), offer.abv != null ? `${offer.abv}%` : null, offer.storeName].filter(Boolean).join(' · ')}
          </p>
          <p className="mt-0.5 text-xs text-gray-600">
            <span className="font-medium text-gray-800">{perL != null ? `${formatEur(perL)}/L` : '€/L unknown'}</span>
            {includeShipping && offer.shipping > 0 && perL != null && <span> incl. delivery</span>}
            {offer.regularPrice != null && offer.regularPrice > offer.price && (
              <>
                {' · '}<span className="line-through">{formatEur(offer.regularPrice)}</span>
                {offer.discountPct != null && <span className="font-medium text-green-700"> −{offer.discountPct}%</span>}
              </>
            )}
            {offer.validUntil && <span> · until {offer.validUntil.slice(0, 10)}</span>}
          </p>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {offer.shelfPriceEstimate && <Badge tone="amber">Estimated shelf price</Badge>}
        <Badge tone={offer.channel === 'online' ? 'indigo' : 'gray'}>{offer.channel === 'online' ? 'Online' : 'In store'}</Badge>
        <Badge tone={stock.tone}>{stock.text}</Badge>
      </div>

      <p className="mt-1.5 text-xs text-gray-600">
        {offer.shelfPriceEstimate ? 'Estimated from the online price; the shelf price may differ' : fulfilmentLabel(offer, includeShipping)}
        {notes.length > 0 && <span className="text-gray-500"> · {notes.join(' · ')}</span>}
      </p>
      {onlineOption && (
        <p className="mt-0.5 text-xs text-gray-600">Also online: {fulfilmentLabel(onlineOption, includeShipping)}</p>
      )}

      {comparison && (
        <p className={`mt-1.5 text-xs font-medium ${comparison.tone === 'cheaper' ? 'text-green-700' : comparison.tone === 'dearer' ? 'text-amber-800' : 'text-gray-700'}`}>
          {comparison.text}
        </p>
      )}

      <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-100 pt-1">
        <p className="min-w-0 truncate text-[11px] text-gray-400">
          {sourceName}{seen ? ` · ${seen}` : ''}
        </p>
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
          {link && (
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 items-center px-2 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
            >
              {LINK_TEXT[link.kind]} {offer.storeName} ↗
            </a>
          )}
        </div>
      </div>
      {children}
    </article>
  )
}
