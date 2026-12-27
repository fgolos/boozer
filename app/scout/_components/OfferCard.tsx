'use client'

import { useState, type ReactNode } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon'
import { formatEur, type RankedOffer, type SortMode } from '@/lib/scout/scoring'
import { formatVolume } from '@/lib/scout/normalize'
import { cardPrices, destination, fulfilmentLabel, fulfilmentNotes, linkLabels, sourceLine, stockLabel, timeAgo, type Tone } from '@/lib/scout-ui/offer-display'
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

const stockTones = { gray: 'neutral', green: 'success', amber: 'warning', red: 'danger', indigo: 'brand' } as const satisfies Record<Tone, string>

function Thumbnail({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-canvas sm:size-16">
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
  const prices = cardPrices(offer, includeShipping)
  const source = sourceLine(offer.sourceId, sourceName, offer.storeName, timeAgo(offer.updatedAt ?? fetchedAt))
  const comparison = purchase ? purchaseComparison(offer.price, purchase) : null
  const discounted = offer.regularPrice != null && offer.regularPrice > offer.price
  // The In store badge already says how a store offer is obtained; the line shows only extra terms.
  const fulfilment = [offer.fulfilment === 'store' ? null : fulfilmentLabel(offer, includeShipping), ...fulfilmentNotes(offer)]
    .filter((part): part is string => part != null)
  const priceClass = (active: boolean) => (active ? 'text-base font-semibold text-ink' : 'text-sm font-medium text-ink-muted')

  return (
    <article className={`rounded-xl border bg-surface p-3 ${excludedWord ? 'border-dashed border-line-strong' : 'border-line'}`}>
      {excludedWord && <Badge tone="warning" className="mb-2">Hidden by “{excludedWord}”</Badge>}
      <div className="flex gap-2 sm:gap-3">
        <Thumbnail src={offer.imageUrl} />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold leading-snug text-ink wrap-anywhere">{offer.title}</h3>
          <p className="mt-0.5 text-sm text-ink-muted wrap-anywhere">
            {[formatVolume(offer.volumeL, offer.packCount), offer.abv != null ? `${offer.abv}%` : null, offer.storeName].filter(Boolean).join(' · ')}
          </p>
          {(discounted || offer.validUntil) && (
            <p className="mt-0.5 text-xs text-ink-muted">
              {discounted && (
                <>
                  <span className="line-through">{formatEur(offer.regularPrice!)}</span>
                  {offer.discountPct != null && <span className="font-medium text-success"> −{offer.discountPct}%</span>}
                  {offer.validUntil && ' · '}
                </>
              )}
              {offer.validUntil && `until ${offer.validUntil.slice(0, 10)}`}
            </p>
          )}
        </div>
        <div className="shrink-0 max-w-2/5 text-right leading-tight tabular-nums wrap-anywhere">
          <p className={priceClass(sort === 'total')}>{formatEur(prices.total)}</p>
          <p className="text-xs text-ink-muted">{prices.feeLabel ?? `per ${prices.unit}`}</p>
          <p className={`mt-1 ${priceClass(sort === 'perL')}`}>{prices.perL != null ? `${formatEur(prices.perL)}/L` : '€/L unknown'}</p>
          {prices.productPrice && <p className="mt-0.5 text-xs text-ink-muted">{prices.productPrice}</p>}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {offer.shelfPriceEstimate && <Badge tone="warning">Estimated shelf price</Badge>}
        <Badge tone={offer.channel === 'online' ? 'brand' : 'neutral'}>{offer.channel === 'online' ? 'Online' : 'In store'}</Badge>
        <Badge tone={stockTones[stock.tone]}>{stock.text}</Badge>
      </div>

      {fulfilment.length > 0 && <p className="mt-1.5 text-sm text-ink-muted">{fulfilment.join(' · ')}</p>}
      {onlineOption && (
        <p className="mt-0.5 text-sm text-ink-muted">Also online: {fulfilmentLabel(onlineOption, includeShipping)}</p>
      )}

      {comparison && (
        <p className={`mt-1.5 text-sm font-medium ${comparison.tone === 'cheaper' ? 'text-success' : comparison.tone === 'dearer' ? 'text-warning' : 'text-ink-muted'}`}>
          {comparison.text}
        </p>
      )}

      {/* Negative margins absorb the 44 px targets' inner spacing so the card padding looks even. */}
      <div className="-mb-2 mt-2 flex flex-wrap items-center justify-end gap-x-2 border-t border-line pt-1">
        {source && <p className="min-w-20 flex-1 py-1 text-xs leading-snug text-ink-muted wrap-anywhere">{source}</p>}
        <div className="flex flex-wrap items-center">
          <Button
            variant="ghost"
            onClick={onWishlist}
            aria-expanded={wishlistOpen}
            aria-label={`Add ${offer.title} to Wishlist`}
          >
            + Wishlist
          </Button>
          {link && links && (
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={links.ariaLabel}
              className="ui-focus flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm font-semibold text-brand-strong hover:bg-brand-soft"
            >
              {links.text}<ExternalLinkIcon />
            </a>
          )}
        </div>
      </div>
      <div className="mt-3 empty:hidden">{children}</div>
    </article>
  )
}
