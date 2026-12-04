import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import PurchaseCardView from '@/supabase/functions/boozer-mcp/shared/purchase-card-view'
import PurchaseCard from '@/components/PurchaseCard'
import { renderPurchaseCard } from '@/supabase/functions/boozer-mcp/purchase-card-render'
import type { Purchase } from '@/lib/types'
import type { PurchaseCardData } from '@/supabase/functions/boozer-mcp/purchase-card-model'
import { PURCHASE_APP_ORIGINS } from '@/supabase/functions/boozer-mcp/purchase-links'

const origin=PURCHASE_APP_ORIGINS.dev
const id='12345678-1234-1234-1234-123456789abc'
const itemId='22345678-1234-1234-1234-123456789abc'
const storeId='32345678-1234-1234-1234-123456789abc'
const card:PurchaseCardData={environment:'dev',id,item_id:itemId,store_id:storeId,item_name:'Synthetic Alpha',store_name:'Synthetic Store',category:'Other',purchased_at:'2026-01-15',quantity:1,unit_volume_ml:1000,unit_price_eur:12.30,price_per_liter_eur:12.30,ppl_color:'#16a34a',notes:null,product_url:'https://www.example.com/a',purchase_url:origin+'/purchases/'+id+'/edit'}
function parse(html:string){return new DOMParser().parseFromString(html,'text/html')}
describe('shared purchase card',()=>{
  it('renders the same structure, classes, text, merchant and color in both adapters',()=>{
    const purchase={id,item_id:itemId,store_id:storeId,item:{id:itemId,name:card.item_name,category:card.category},store:{id:storeId,name:card.store_name},purchased_at:card.purchased_at,quantity:card.quantity,unit_volume_ml:card.unit_volume_ml,unit_price_eur:String(card.unit_price_eur),product_url:card.product_url,notes:null} as Purchase
    const pwa=parse(renderToStaticMarkup(<PurchaseCard purchase={purchase} pplColor={card.ppl_color}/>))
    const mcp=parse(renderPurchaseCard(card))
    expect(pwa.querySelector('.bpc')!.textContent).toBe(mcp.querySelector('.bpc')!.textContent)
    expect(pwa.querySelector('.bpc-ppl')!.className).toBe(mcp.querySelector('.bpc-ppl')!.className)
    expect(pwa.querySelector('.bpc-ppl')!.classList.contains('bpc-green')).toBe(true)
    const links=(doc:Document)=>Array.from(doc.querySelectorAll<HTMLAnchorElement>('.bpc a'),a=>[a.textContent,new URL(a.getAttribute('href')!,origin).href])
    expect(links(pwa)).toEqual(links(mcp))
    expect(links(mcp).some(([label])=>label==='example.com')).toBe(true)
    expect(pwa.body.textContent).not.toContain('Copy link')
    expect(mcp.body.textContent).not.toContain('BOOZER DEV')
  })
  it('preserves context, absent volume and unsafe merchant fallback',()=>{
    const html=renderToStaticMarkup(<PurchaseCardView name="Synthetic" category="Other" purchaseHref="/purchases/test/edit" purchasedAt="2026-01-15" quantity={1} volumeMl={null} unitPrice={12.30} notes={null} productUrl="javascript:alert(1)" context="item"/>)
    const doc=parse(html)
    expect(doc.body.textContent).not.toContain('Other')
    expect(doc.body.textContent).not.toContain('mL')
    expect(doc.querySelector('.bpc-ppl')!.textContent).toBe('—')
    expect(doc.querySelectorAll('.bpc a')).toHaveLength(1)
  })
})
