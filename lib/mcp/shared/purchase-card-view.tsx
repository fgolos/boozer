import React, { type ComponentType, type ReactNode } from 'react'
import { computePricePerLiter, formatPricePerLiter, formatPrice, formatDate, getProductUrlLink, PRICE_TIERS, type PricePerLiter, type PriceTier } from './purchase-card-format.ts'

export type CardLinkProps = { href: string; className: string; children: ReactNode; external?: boolean; 'aria-label'?: string }
export type PurchaseCardViewProps = {
  name: string; category?: string | null; storeName?: string | null
  itemHref?: string; storeHref?: string; purchaseHref: string
  purchasedAt: string; quantity: number; volumeMl: number | null; unitPrice: string | number
  productUrl: string | null; notes: string | null; pplColor?: string
  context?: 'default' | 'store' | 'item'
  LinkComponent?: ComponentType<CardLinkProps>
}
export function AnchorLink({href,className,children,external,'aria-label':label}: CardLinkProps) {
  return <a href={href} className={className} aria-label={label} target={external?'_blank':undefined} rel={external?'noopener noreferrer':undefined}>{children}</a>
}

export function PriceTierMarker({ tier, decorative = false }: { tier: PriceTier; decorative?: boolean }) {
  return (
    <span className={`bpc-marker bpc-${tier.key}`} role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : `${tier.label} of this item's €/L range`} aria-hidden={decorative || undefined}>
      {PRICE_TIERS.map((position) => (
        <span key={position.key} className={tier === position ? 'bpc-segment bpc-segment-active' : 'bpc-segment'} />
      ))}
    </span>
  )
}

export function PurchasePricePerLiter({ value, pplColor, markerLast = false }: {
  value: PricePerLiter; pplColor?: string; markerLast?: boolean
}) {
  const tier = value === null ? undefined : PRICE_TIERS.find(({ legacyColor }) => legacyColor === pplColor)
  const marker = tier ? <PriceTierMarker tier={tier} /> : null
  return (
    <span className={`bpc-ppl${tier ? ` bpc-${tier.key}` : ''}`}>
      {!markerLast && marker}
      <span>{formatPricePerLiter(value)}</span>
      {markerLast && marker}
    </span>
  )
}

// A non-breaking space glues each dot to the preceding part, so wrapped lines never start with one.
function dotted(...parts: ReactNode[]) {
  const shown = parts.filter(Boolean)
  return shown.map((part, index) => <React.Fragment key={index}>
    {part}{index < shown.length - 1 && <><span aria-hidden="true">{'\u00a0·'}</span>{' '}</>}
  </React.Fragment>)
}

export default function PurchaseCardView(p: PurchaseCardViewProps) {
  const Link = p.LinkComponent ?? AnchorLink
  const merchant = getProductUrlLink(p.productUrl)
  const ppl = computePricePerLiter(p.unitPrice,p.volumeMl)
  const notes = p.notes?.split(/(https?:\/\/[^\s]+)/g)
  const date = formatDate(p.purchasedAt)
  const itemContext = p.context === 'item'
  const showStore = p.context !== 'store'
  const showItemLink = !itemContext && p.itemHref
  return <div className="bpc">
    <div className="bpc-top">
      <Link href={p.purchaseHref} className="bpc-name">{itemContext ? date : p.name}</Link>
      <PurchasePricePerLiter value={ppl} pplColor={p.pplColor} />
    </div>
    <div className="bpc-line">{dotted(
      !itemContext && p.category ? <span>{p.category}</span> : null,
      p.volumeMl != null ? <span>{p.volumeMl} mL</span> : null,
      <span>{formatPrice(p.unitPrice)}</span>,
      <span>qty {p.quantity}</span>,
    )}</div>
    <div className="bpc-line bpc-meta">{dotted(
      !itemContext && <span>{date}</span>,
      showStore && (p.storeHref
        ? <Link href={p.storeHref} className="bpc-link">{p.storeName ?? 'Unknown store'}</Link>
        : <span>{p.storeName ?? 'Unknown store'}</span>),
      merchant && <Link href={merchant.href} className="bpc-link bpc-external" external aria-label={`${merchant.label} (opens in a new tab)`}>{merchant.label}</Link>,
      showItemLink && <Link href={showItemLink} className="bpc-link bpc-nowrap" aria-label={`Item details: ${p.name}`}>Item details</Link>,
    )}</div>
    {notes ? <div className="bpc-notes">{notes.map((part,index)=>{
      const url = getProductUrlLink(part)
      return /^https?:\/\//.test(part)&&url ? <Link key={index} href={url.href} className="bpc-link" external>{part}</Link> : <span key={index}>{part}</span>
    })}</div> : null}
  </div>
}
