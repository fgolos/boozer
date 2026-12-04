import { describe, expect, it, vi } from 'vitest'
import { runInNewContext } from 'node:vm'
import { purchaseCardFromQuery } from '@/supabase/functions/boozer-mcp/purchase-card-model'
import { PURCHASE_CARD_HTML, PURCHASE_CARD_META, PURCHASE_CARD_MIME } from '@/supabase/functions/boozer-mcp/purchase-card-ui'
import { PURCHASE_APP_ORIGINS } from '@/supabase/functions/boozer-mcp/purchase-links'

const id = '12345678-1234-1234-1234-123456789abc'
const itemId = '22345678-1234-1234-1234-123456789abc'
const storeId = '32345678-1234-1234-1234-123456789abc'
const row = { id, item_id: itemId, store_id: storeId, item_name: 'Synthetic <img src=x onerror=alert(1)>', category: 'Other',
  store_name: 'Synthetic store', purchased_at: '2026-01-15', quantity: 2,
  unit_volume_ml: 700, unit_price_eur: 12.30, notes: '<script>not executable</script>', user_id: 'private' }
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
  it('uses the Apps bridge, escapes private text and opens only exact DEV item, store and purchase URLs on click', () => {
    const doc = new DOMParser().parseFromString(PURCHASE_CARD_HTML,'text/html')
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
    runInNewContext(script,{window,document:doc,Intl,Date,ResizeObserver:MockResizeObserver})
    expect(parent.postMessage.mock.calls[0][0]).toMatchObject({method:'ui/initialize',id:1})
    const send = (data:unknown, source:unknown=parent) => listener({source,data})
    send({jsonrpc:'2.0',id:1,result:{}})
    expect(parent.postMessage.mock.calls[1][0]).toMatchObject({method:'ui/notifications/initialized'})
    expect(parent.postMessage.mock.calls[2][0]).toMatchObject({method:'ui/notifications/size-changed',params:{height:27}})
    resize()
    expect(parent.postMessage.mock.calls).toHaveLength(3)
    const card = purchaseCardFromQuery(query,id)!
    const result = {jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{structuredContent:{environment:'dev',result:card}}}
    send(result,{})
    expect(doc.getElementById('card')!.hidden).toBe(true)
    bodyHeight = 73.4
    send(result)
    expect(doc.getElementById('card')!.hidden).toBe(false)
    expect(doc.getElementById('name')!.textContent).toBe(row.item_name)
    expect(doc.querySelector('#name img')).toBeNull()
    expect(doc.querySelector('#notes script')).toBeNull()
    expect(doc.getElementById('ppl')!.textContent).toBe('€17.57/L')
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
      ['name', PURCHASE_APP_ORIGINS.dev + '/items/' + itemId],
      ['store', PURCHASE_APP_ORIGINS.dev + '/stores/' + storeId],
      ['date', card.purchase_url],
    ]
    expectedLinks.forEach(([element, url], index) => {
      const link = doc.getElementById(element)!
      expect(link.tagName).toBe('A')
      expect(link.getAttribute('href')).toBe(url)
      link.click()
      expect(parent.postMessage.mock.calls[5 + index][0]).toMatchObject({method:'ui/open-link',params:{url}})
      send({jsonrpc:'2.0',id:2 + index,result:{}})
    })
    send({...result,params:{structuredContent:{environment:'prod',result:card}}})
    expect(doc.getElementById('card')!.hidden).toBe(true)
    expect(doc.getElementById('name')!.textContent).toBe('')
    for (const element of ['name','store','date']) expect(doc.getElementById(element)!.hasAttribute('href')).toBe(false)
    expect(PURCHASE_CARD_META.ui.csp.connectDomains).toEqual([])
    expect(PURCHASE_CARD_MIME).toBe('text/html;profile=mcp-app')
  })
})
