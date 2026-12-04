import { describe, expect, it, vi } from 'vitest'
import { runInNewContext } from 'node:vm'
import { purchaseCardFromQuery, getCardPplColor } from '@/supabase/functions/boozer-mcp/purchase-card-model'
import { renderPurchaseCard } from '@/supabase/functions/boozer-mcp/purchase-card-render'
import { purchaseCardHtml, purchaseCardUri, PURCHASE_CARD_META, PURCHASE_CARD_MIME } from '@/supabase/functions/boozer-mcp/purchase-card-ui'
import { PURCHASE_APP_ORIGINS } from '@/supabase/functions/boozer-mcp/purchase-links'

const id = '12345678-1234-1234-1234-123456789abc'
const itemId = '22345678-1234-1234-1234-123456789abc'
const storeId = '32345678-1234-1234-1234-123456789abc'
const row = { id, item_id: itemId, store_id: storeId, item_name: 'Synthetic <img src=x onerror=alert(1)>', category: 'Other',
  store_name: 'Synthetic store', purchased_at: '2026-01-15', quantity: 2,
  unit_volume_ml: 700, unit_price_eur: 12.30, product_url: 'https://www.example.com/merchant', notes: '<script>not executable</script> https://example.com/note', user_id: 'private' }
const query = { environment: 'dev', contract_version: 4, matched_purchases: 1, group_by: [], rows: [row] }

describe('DEV purchase card data', () => {
  it('projects only the exact owned row and uses the DEV canonical URL', () => {
    const card = purchaseCardFromQuery(query, id)!
    expect(card.purchase_url).toBe(PURCHASE_APP_ORIGINS.dev + '/purchases/' + id + '/edit')
    expect(card.item_id).toBe(itemId)
    expect(card.store_id).toBe(storeId)
    expect(card.price_per_liter_eur).toBeCloseTo(17.57142857)
    expect(card).not.toHaveProperty('user_id')
    expect(purchaseCardFromQuery({...query, rows: [{...row, unit_volume_ml:null}]},id)?.price_per_liter_eur).toBeNull()
  })
  it('fails closed on wrong environment, aggregate, wrong ID, missing or invalid values', () => {
    expect(purchaseCardFromQuery({...query, environment:'prod'}, id)).toBeNull()
    expect(purchaseCardFromQuery({...query, group_by:['year']}, id)).toBeNull()
    expect(purchaseCardFromQuery({...query, matched_purchases:0, rows:[]}, id)).toBeNull()
    expect(purchaseCardFromQuery({...query, rows:[{...row, id:'other'}]},id)).toBeNull()
    expect(purchaseCardFromQuery({...query, rows:[{...row, unit_price_eur:-1}]},id)).toBeNull()
    expect(purchaseCardFromQuery({...query, rows:[{...row, item_id:'https://evil.example'}]},id)).toBeNull()
    expect(purchaseCardFromQuery({...query, rows:[{...row, store_id:null}]},id)).toBeNull()
  })
})
describe('purchase card widget', () => {
  it.each(['dev','prod'] as const)('uses the Apps bridge, escapes private text and opens only exact %s item, store and purchase URLs on click', (environment) => {
    const origin=PURCHASE_APP_ORIGINS[environment]
    const other=environment==='dev'?'prod':'dev'
    const doc = new DOMParser().parseFromString(purchaseCardHtml(environment),'text/html')
    const script = doc.querySelector('script')!.textContent!
    let bodyHeight = 24.2
    doc.body.getBoundingClientRect = () => ({ height: bodyHeight } as DOMRect)
    const parent = {postMessage:vi.fn()}
    let listener: (event: {source:unknown,data:unknown}) => void = () => { throw new Error('No message listener') }
    const window = {parent,addEventListener: (_name:string, fn:typeof listener) => {listener=fn}}
    let resize = () => {}
    class MockResizeObserver {
      constructor(callback: () => void) { resize = callback }
      observe() {}
    }
    runInNewContext(script,{window,document:doc,Intl,Date,URL,ResizeObserver:MockResizeObserver})
    expect(parent.postMessage.mock.calls[0][0]).toMatchObject({method:'ui/initialize',id:1})
    const send = (data:unknown, source:unknown=parent) => listener({source,data})
    send({jsonrpc:'2.0',id:1,result:{}})
    expect(parent.postMessage.mock.calls[1][0]).toMatchObject({method:'ui/notifications/initialized'})
    expect(parent.postMessage.mock.calls[2][0]).toMatchObject({method:'ui/notifications/size-changed',params:{height:27}})
    resize()
    expect(parent.postMessage.mock.calls).toHaveLength(3)
    const card = purchaseCardFromQuery({...query,environment},id,environment)!
    card.ppl_color = '#16a34a'
    const result = {jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{structuredContent:{environment,result:card,card_html:renderPurchaseCard(card)}}}
    send(result,{})
    expect(doc.getElementById('card')!.hidden).toBe(true)
    bodyHeight = 73.4
    send(result)
    expect(doc.getElementById('card')!.hidden).toBe(false)
    expect(doc.querySelector('.bpc-name')!.textContent).toBe(row.item_name)
    expect(doc.querySelector('.bpc-name img')).toBeNull()
    expect(doc.querySelector('.bpc-notes script')).toBeNull()
    expect(doc.querySelector('.bpc-ppl')!.textContent).toBe('€17.57/L')
    expect(doc.querySelector('.bpc-ppl')!.classList.contains('bpc-green')).toBe(true)
    expect(parent.postMessage.mock.calls[3][0]).toMatchObject({method:'ui/notifications/size-changed',params:{height:76}})
    resize()
    expect(parent.postMessage.mock.calls).toHaveLength(4)
    bodyHeight = 166.1
    resize()
    expect(parent.postMessage.mock.calls[4][0]).toMatchObject({method:'ui/notifications/size-changed',params:{height:169}})
    expect(doc.getElementById('status')!.textContent).toBe('')
    expect(doc.querySelector('#card button')).toBeNull()
    expect(doc.querySelector('#card .footer')).toBeNull()
    expect(doc.getElementById('card')!.textContent).not.toContain('BOOZER DEV')
    const expectedLinks = [
      origin + '/items/' + itemId,
      origin + '/stores/' + storeId,
      card.purchase_url,
      'https://www.example.com/merchant',
      'https://example.com/note',
    ]
    expectedLinks.forEach((url, index) => {
      const link = doc.querySelectorAll<HTMLAnchorElement>('#card a')[index]!
      expect(link.tagName).toBe('A')
      expect(link.getAttribute('href')).toBe(url)
      link.click()
      expect(parent.postMessage.mock.calls[5 + index][0]).toMatchObject({method:'ui/open-link',params:{url}})
      send({jsonrpc:'2.0',id:2 + index,result:{}})
    })
    send({...result,params:{structuredContent:{environment:other,result:card,card_html:renderPurchaseCard(card)}}})
    expect(doc.getElementById('card')!.hidden).toBe(true)
    expect(doc.querySelector('#card .bpc')).toBeNull()
    expect(doc.querySelector('#card a')).toBeNull()
    send({...result,params:{structuredContent:{environment,result:card,card_html:'<div class="bpc" onclick="alert(1)"><img src="https://evil.example/x"><a href="javascript:alert(1)">bad</a><a href="https://evil.example">wrong</a><script>alert(1)</script></div>'}}})
    expect(doc.querySelector('#card img,#card script,#card [onclick],#card a[href]')).toBeNull()
    expect(PURCHASE_CARD_META.ui.csp.connectDomains).toEqual([])
    expect(PURCHASE_CARD_MIME).toBe('text/html;profile=mcp-app')
  })
})

describe('full item price history', () => {
  it('uses the existing color formula across snapshot pages and declines incomplete history', async () => {
    const card = purchaseCardFromQuery(query,id)!
    const second = {...row,id:'42345678-1234-1234-1234-123456789abc',unit_price_eur:24.60}
    const page = {environment:'dev',contract_version:4,group_by:[],snapshot:'snapshot',matched_purchases:2,result_count:2}
    const read=vi.fn().mockResolvedValueOnce({...page,rows:[row],next_offset:1}).mockResolvedValueOnce({...page,rows:[second],next_offset:null})
    expect(await getCardPplColor(card,read)).toBe('#16a34a')
    expect(read.mock.calls[1][0]).toMatchObject({filters:{item_ids:[itemId]},offset:1,snapshot:'snapshot'})
    expect(await getCardPplColor(card,async()=>({...page,rows:[row],next_offset:null}))).toBeUndefined()
    expect(await getCardPplColor(card,async()=>({...page,rows:[{...row,unit_price_eur:99},second],next_offset:null}))).toBeUndefined()
  })
})

it('binds PROD result and price history to PROD only',async()=>{
  const prodQuery={...query,environment:'prod',next_offset:null,result_count:1,snapshot:'fixture'}
  const card=purchaseCardFromQuery(prodQuery,id,'prod')!
  expect(card.environment).toBe('prod')
  expect(card.purchase_url).toBe(PURCHASE_APP_ORIGINS.prod+'/purchases/'+id+'/edit')
  expect(renderPurchaseCard(card)).not.toContain(PURCHASE_APP_ORIGINS.dev)
  expect(purchaseCardFromQuery(query,id,'prod')).toBeNull()
  expect(await getCardPplColor(card,async()=>prodQuery)).toBe('#16a34a')
  expect(await getCardPplColor(card,async()=>({...prodQuery,environment:'dev'}))).toBeUndefined()
  expect(purchaseCardUri('prod')).not.toBe(purchaseCardUri('dev'))
})
