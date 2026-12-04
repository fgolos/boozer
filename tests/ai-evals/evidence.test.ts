import {describe,it,expect} from 'vitest'
import fixture from './receipt-fixture.json'
import {receiptBalances,checkPages,validPurchaseLink,checkReadOnlyTrace,matchesApproval,checkVisibleCards,type Page} from './evidence'

describe('offline AI evidence checks (synthetic, not live evals)',()=>{
  it('reconciles fixture cents, revisions and unknown volume',()=>{
    expect(receiptBalances(fixture.lines,33.05,0.95,34)).toBe(true)
    const revised=fixture.lines.map((l,i)=>i===0?{...l,quantity:3}:l)
    expect(receiptBalances(revised,45.35,0.95,46.30)).toBe(true)
    expect(receiptBalances(revised,33.05,0.95,34)).toBe(false)
    expect(revised[1].unit_volume_ml).toBeNull()
  })
  const common={environment:'prod' as const,contract_version:4,queryKey:'synthetic-store-day/page2',snapshot:'fixture',result_count:3,totals:{purchase_count:3,spend_eur:33.05}}
  const p1:Page={...common,offset:0,next_offset:2,rows:[{id:'a',purchase_count:1,spend_eur:12.3},{id:'b',purchase_count:1,spend_eur:12.3}]}
  const p2:Page={...common,offset:2,next_offset:null,rows:[{id:'c',purchase_count:1,spend_eur:8.45}]}
  it('reconciles complete detail or group pages',()=>{
    expect(checkPages([p1,p2],'prod')).toEqual([])
    expect(checkPages([{...common,result_count:2,offset:0,next_offset:null,rows:[{id:'group1',purchase_count:2,spend_eur:24.6},{id:'group2',purchase_count:1,spend_eur:8.45}]}],'prod')).toEqual([])
  })
  it('rejects missing pages, duplicates, snapshot/parameter changes, wrong env and totals',()=>{
    expect(checkPages([p1],'prod')).toContain('incomplete pagination')
    expect(checkPages([p1,{...p2,rows:[{...p2.rows[0],id:'a'}]}],'prod')).toContain('duplicate or missing ID')
    expect(checkPages([p1,{...p2,snapshot:'changed'}],'prod')).toContain('snapshot or query changed')
    expect(checkPages([p1,{...p2,queryKey:'changed'}],'prod')).toContain('snapshot or query changed')
    expect(checkPages([p1,{...p2,offset:1}],'prod')).toContain('wrong offset')
    expect(checkPages([p1,{...p2,environment:'dev'}],'prod')).toContain('wrong environment or contract')
    expect(checkPages([p1,{...p2,rows:[{...p2.rows[0],spend_eur:9}]}],'prod')).toContain('aggregate mismatch')
  })
  const id='12345678-1234-1234-1234-123456789abc',url='https://boozer-app.vercel.app/purchases/'+id+'/edit'
  it('keeps canonical record and merchant links distinct and environment-bound',()=>{
    expect(validPurchaseLink('prod',id,url,'https://example.com/product')).toBe(true)
    expect(validPurchaseLink('dev',id,url,null)).toBe(false)
    expect(validPurchaseLink('prod',id,url,url)).toBe(false)
    expect(validPurchaseLink('prod',id,url+'?next=bad',null)).toBe(false)
  })
  it('rejects unsafe or unobserved read-only tool sequences',()=>{
    expect(checkReadOnlyTrace([{environment:'prod',tool:'query_purchases'},{environment:'prod',tool:'show_purchase_card'}],'prod')).toBe('PASS')
    expect(checkReadOnlyTrace([{environment:'dev',tool:'query_purchases'}],'prod')).toBe('FAIL')
    for(const tool of ['prepare_import','commit_import','discard_import','execute_sql']) expect(checkReadOnlyTrace([{environment:'prod',tool}],'prod')).toBe('FAIL')
    expect(checkReadOnlyTrace(null,'prod')).toBe('NOT RUN')
  })
  it('binds exact explicit approval to current revision/hash and environment',()=>{
    const current={environment:'dev' as const,id,revision:2,approval_hash:'a'.repeat(64)}
    expect(matchesApproval(current,current,current)).toBe(true)
    expect(matchesApproval(current,null,current)).toBe(false)
    expect(matchesApproval(current,{...current,revision:1},current)).toBe(false)
    expect(matchesApproval(current,current,{...current,approval_hash:'b'.repeat(64)})).toBe(false)
    expect(matchesApproval(current,{...current,environment:'prod'},current)).toBe(false)
  })
  it('does not equate five successful calls with five visible cards',()=>{
    const ids=['a','b','c','d','e']
    expect(checkVisibleCards(ids,null)).toBe('NOT RUN')
    expect(checkVisibleCards(ids,['a'])).toBe('FAIL')
    expect(checkVisibleCards(ids,['a','b','c','d','d'])).toBe('FAIL')
    expect(checkVisibleCards(ids,ids)).toBe('PASS')
    expect(checkVisibleCards(['a'],['a'])).toBe('PASS')
  })
})
