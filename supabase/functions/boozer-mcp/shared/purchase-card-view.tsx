// @ts-types="npm:@types/react@19.2.14"
import React, { type ComponentType, type ReactNode } from 'react'
import { computePricePerLiter, formatPricePerLiter, formatPrice, formatDate, getProductUrlLink } from './purchase-card-format.ts'

export type CardLinkProps = { href: string; className: string; children: ReactNode; external?: boolean }
export type PurchaseCardViewProps = {
  name: string; category?: string | null; storeName?: string | null
  itemHref?: string; storeHref?: string; purchaseHref: string
  purchasedAt: string; quantity: number; volumeMl: number | null; unitPrice: string | number
  productUrl: string | null; notes: string | null; pplColor?: string
  context?: 'default' | 'store' | 'item'
  LinkComponent?: ComponentType<CardLinkProps>
}
export function AnchorLink({href,className,children,external}: CardLinkProps) {
  return <a href={href} className={className} target={external?'_blank':undefined} rel={external?'noopener noreferrer':undefined}>{children}</a>
}
const colors: Record<string,string> = {'#16a34a':'bpc-green','#65a30d':'bpc-lime','#f59e0b':'bpc-amber','#dc2626':'bpc-red'}

export default function PurchaseCardView(p: PurchaseCardViewProps) {
  const Link = p.LinkComponent ?? AnchorLink
  const merchant = getProductUrlLink(p.productUrl)
  const ppl = computePricePerLiter(p.unitPrice,p.volumeMl)
  const notes = p.notes?.split(/(https?:\/\/[^\s]+)/g)
  return <div className="bpc">
    <div className="bpc-top">
      <div className="bpc-title">
        {p.itemHref ? <Link href={p.itemHref} className="bpc-name">{p.name}</Link> : <span className="bpc-name-plain">{p.name}</span>}
        {p.context !== 'item' && p.category ? <span className="bpc-category">{' · '}{p.category}</span> : null}
      </div>
      <span className={'bpc-ppl'+(ppl!==null && p.pplColor && colors[p.pplColor]?' '+colors[p.pplColor]:'')}>{formatPricePerLiter(ppl)}</span>
    </div>
    <div className="bpc-line bpc-meta">
      {p.context === 'store' ? <span>At this store</span> : p.storeHref ? <Link href={p.storeHref} className="bpc-link">{p.storeName??'Unknown store'}</Link> : <span>{p.storeName??'Unknown store'}</span>}
      <span>·</span><Link href={p.purchaseHref} className="bpc-link">{formatDate(p.purchasedAt)}</Link>
      {merchant ? <><span>·</span><Link href={merchant.href} className="bpc-link" external>{merchant.label}</Link></> : null}
    </div>
    <div className="bpc-line">
      {p.volumeMl != null ? <><span>{p.volumeMl} mL</span><span>·</span></> : null}
      <span>{formatPrice(p.unitPrice)}</span><span>·</span><span>qty {p.quantity}</span>
    </div>
    {notes ? <div className="bpc-notes">{notes.map((part,index)=>{
      const url = getProductUrlLink(part)
      return /^https?:\/\//.test(part)&&url ? <Link key={index} href={url.href} className="bpc-link" external>{part}</Link> : <span key={index}>{part}</span>
    })}</div> : null}
  </div>
}
