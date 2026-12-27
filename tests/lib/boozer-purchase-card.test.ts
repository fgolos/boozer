import { describe, expect, it, vi } from 'vitest'
import { runInNewContext } from 'node:vm'
import { renderToStaticMarkup } from 'react-dom/server'
import { purchaseCardFromQuery, getCardPplColor, purchaseCardsFromQuery, purchaseCardsTotal, resolveCardIds, MAX_PURCHASE_CARDS } from '@/lib/mcp/purchase-card-model'
import { renderPurchaseCard as renderCard } from '@/lib/mcp/purchase-card-render'
import type { PurchaseCardData } from '@/lib/mcp/purchase-card-model'
import { purchaseCardHtml, purchaseCardUri, PURCHASE_CARD_META, PURCHASE_CARD_MIME } from '@/lib/mcp/purchase-card-ui'
import { PURCHASE_APP_ORIGINS } from '@/lib/mcp/purchase-links'
import { makeHandler } from '@/lib/mcp/handler'
import { DEV_ISSUER, resolveTarget } from '@/lib/mcp/security'

const id = '12345678-1234-1234-1234-123456789abc'
const renderPurchaseCard = (card: PurchaseCardData) => renderCard(card, renderToStaticMarkup)
const itemId = '22345678-1234-1234-1234-123456789abc'
const storeId = '32345678-1234-1234-1234-123456789abc'
const row = { id, item_id: itemId, store_id: storeId, item_name: 'Synthetic <img src=x onerror=alert(1)>', category: 'Other',
  store_name: 'Synthetic store', purchased_at: '2026-01-15', quantity: 2,
  unit_volume_ml: 700, unit_price_eur: 12.30, product_url: 'https://www.example.com/merchant', notes: '<script>not executable</script> https://example.com/note', user_id: 'private' }
const query = { environment: 'dev', contract_version: 4, matched_purchases: 1, group_by: [], rows: [row] }

it('renders purchase cards through the MCP transport', async () => {
  const target = resolveTarget({
    BOOZER_MCP_ENV: 'dev', NEON_AUTH_BASE_URL: DEV_ISSUER,
    BOOZER_MCP_RESOURCE_URL: 'http://localhost:3434/api/mcp',
  })!
  const rpc = vi.fn().mockResolvedValue({
    data: { ...query, result_count: 1, next_offset: null, snapshot: 'fixture' },
    error: null,
  })
  const response = await makeHandler({ rpc }, target).fetch(new Request(target.resource, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'show_purchase_card', arguments: { id } } }),
  }))
  const body = await response.text()
  expect(response.status).toBe(200)
  expect(body).toContain('card_html')
  expect(body).toContain('Synthetic')
  expect(body).not.toContain('isError')
  expect(rpc).toHaveBeenCalled()
})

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
    expect(doc.querySelector('.bpc-marker[role="img"]')?.getAttribute('aria-label')).toBe("Lowest quarter of this item's €/L range")
    expect(doc.querySelector('.bpc-marker .bpc-segment-active')).not.toBeNull()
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
      card.purchase_url,
      origin + '/stores/' + storeId,
      'https://www.example.com/merchant',
      origin + '/items/' + itemId,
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

describe('multiple cards in one MCP App (#31)',()=>{
  const makeRows=(count:number)=>Array.from({length:count},(_,i)=>({...row,id:(''+(i+10)).padStart(8,'0')+'-1234-1234-1234-123456789abc',item_name:'Synthetic '+(i+1),quantity:i+1,unit_price_eur:10.01,notes:i===1?'Long note '.repeat(300)+' https://example.com/note-two':null,product_url:'https://example.com/product-'+(i+1)}))
  const batchQuery=(rows:ReturnType<typeof makeRows>,environment:'dev'|'prod'='dev')=>({...query,environment,matched_purchases:rows.length,result_count:rows.length,next_offset:null,rows})
  it('accepts single or bounded distinct IDs only',()=>{
    const ids=makeRows(MAX_PURCHASE_CARDS).map(r=>r.id)
    expect(resolveCardIds({id})).toEqual([id])
    expect(resolveCardIds({ids:[id]})).toEqual([id])
    expect(resolveCardIds({ids})).toEqual(ids)
    for(const input of [{},{id,ids:[id]},{ids:[]},{ids:[id,id.toUpperCase()]},{ids:[id,'bad']},{ids:makeRows(MAX_PURCHASE_CARDS+1).map(r=>r.id)}]) expect(resolveCardIds(input)).toBeNull()
  })
  it.each([1,2,5,MAX_PURCHASE_CARDS])('returns all %s exact rows in caller order and computes cents',count=>{
    const rows=makeRows(count),ids=rows.map(r=>r.id)
    const cards=purchaseCardsFromQuery(batchQuery([...rows].reverse()),ids,'dev')!
    expect(cards.map(c=>c.id)).toEqual(ids)
    expect(cards.every(c=>!('user_id' in c))).toBe(true)
    expect(purchaseCardsTotal(cards)).toBe(1001*count*(count+1)/2/100)
  })
  it('rejects the entire batch on missing, foreign, duplicate, malformed or partial rows',()=>{
    const rows=makeRows(5),ids=rows.map(r=>r.id),q=batchQuery(rows)
    for(const data of [{...q,environment:'prod'},{...q,next_offset:4},{...q,result_count:6},{...q,matched_purchases:4},{...q,rows:rows.slice(1)},{...q,rows:[rows[0],...rows.slice(0,4)]},{...q,rows:[{...rows[0],id},...rows.slice(1)]},{...q,rows:[{...rows[0],item_id:'bad'},...rows.slice(1)]}]) expect(purchaseCardsFromQuery(data,ids,'dev')).toBeNull()
    expect(purchaseCardsFromQuery(q,[ids[0],ids[0]],'dev')).toBeNull()
    const cards=purchaseCardsFromQuery(q,ids,'dev')!
    expect(purchaseCardsTotal([{...cards[0],unit_price_eur:1.234}])).toBeNull()
  })
  it.each(['dev','prod'] as const)('renders 2, 5 and 10 cards and resets to single in %s',environment=>{
    const doc=new DOMParser().parseFromString(purchaseCardHtml(environment),'text/html')
    let height=24
    doc.body.getBoundingClientRect=()=>({height} as DOMRect)
    const parent={postMessage:vi.fn()}
    let listener: (event:{source:unknown,data:unknown})=>void=()=>{}
    let resize=()=>{}
    class Observer{constructor(fn:()=>void){resize=fn}observe(){}}
    runInNewContext(doc.querySelector('script')!.textContent!,{window:{parent,addEventListener:(_name:string,fn:typeof listener)=>{listener=fn}},document:doc,Intl,Date,URL,ResizeObserver:Observer})
    const send=(data:unknown)=>listener({source:parent,data})
    send({jsonrpc:'2.0',id:1,result:{}})
    const render=(structuredContent:unknown)=>send({jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{structuredContent}})
    const build=(count:number)=>{
      const rows=makeRows(count),cards=purchaseCardsFromQuery(batchQuery(rows,environment),rows.map(r=>r.id),environment)!
      return {environment,result:{cards,count,total_eur:purchaseCardsTotal(cards)},card_html:cards.map(renderPurchaseCard)}
    }
    for(const count of [2,5,MAX_PURCHASE_CARDS]){
      const envelope=build(count);height=count*150;render(envelope)
      expect(doc.querySelectorAll('#card > .bpc')).toHaveLength(count)
      expect(Array.from(doc.querySelectorAll('#card .bpc-name'),n=>n.textContent)).toEqual(envelope.result.cards.map(c=>c.item_name))
      expect(doc.getElementById('summary')!.textContent).toContain(count+' purchases')
      expect(doc.getElementById('summary')!.textContent).toContain(new Intl.NumberFormat('en',{style:'currency',currency:'EUR'}).format(envelope.result.total_eur!))
      expect(parent.postMessage.mock.calls.at(-1)?.[0]).toMatchObject({method:'ui/notifications/size-changed',params:{height:height+2}})
      const before=parent.postMessage.mock.calls.length;resize();expect(parent.postMessage.mock.calls).toHaveLength(before)
    }
    const envelope=build(5)
    render(envelope)
    const link=doc.querySelector<HTMLAnchorElement>('#card > .bpc:nth-child(5) a[href="'+envelope.result.cards[4].purchase_url+'"]')!
    link.click()
    expect(parent.postMessage.mock.calls.at(-1)?.[0]).toMatchObject({method:'ui/open-link',params:{url:envelope.result.cards[4].purchase_url}})
    render({...envelope,card_html:envelope.card_html.slice(1)})
    expect(doc.getElementById('card')!.hidden).toBe(true)
    expect(doc.getElementById('summary')!.hidden).toBe(true)
    render({...envelope,result:{...envelope.result,total_eur:0}})
    expect(doc.querySelectorAll('#card .bpc')).toHaveLength(0)
    render({...envelope,result:{...envelope.result,cards:[{...envelope.result.cards[0],environment:environment==='prod'?'dev':'prod'},...envelope.result.cards.slice(1)]}})
    expect(doc.querySelectorAll('#card .bpc')).toHaveLength(0)
    const unsafe=[...envelope.card_html]
    unsafe[0]='<div class="bpc"><a href="'+envelope.result.cards[1].purchase_url+'">other card</a><script>alert(1)</script></div>'
    render({...envelope,card_html:unsafe})
    expect(doc.querySelector('#card > .bpc:first-child a[href]')).toBeNull()
    expect(doc.querySelector('#card script')).toBeNull()
    const single=envelope.result.cards[0]
    render({environment,result:single,card_html:renderPurchaseCard(single)})
    expect(doc.querySelectorAll('#card > .bpc')).toHaveLength(1)
    expect(doc.getElementById('summary')!.hidden).toBe(true)
  })
})
