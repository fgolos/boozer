import { describe, expect, it } from 'vitest'
import { addPurchaseLinks, purchaseUrl, purchaseEnvironment, PURCHASE_APP_ORIGINS, isPurchaseId } from '@/supabase/functions/boozer-mcp/purchase-links'
import { safeNext, loginPath, authCallbackUrl } from '@/lib/auth-next'

const id = '12345678-1234-1234-1234-123456789abc'
const path = '/purchases/' + id + '/edit'
describe('purchase links', () => {
  it('uses the pinned environment and rejects invalid identities', () => {
    expect(purchaseEnvironment('https://buvcwmdnvolbfvaypqti.supabase.co')).toBe('prod')
    expect(purchaseEnvironment('https://frkiqzufgtcmruycajkp.supabase.co')).toBe('dev')
    expect(purchaseEnvironment('https://other.example')).toBeNull()
    expect(purchaseUrl('prod', id)).toBe(PURCHASE_APP_ORIGINS.prod + path)
    expect(purchaseUrl('dev', id)).toBe(PURCHASE_APP_ORIGINS.dev + path)
    expect(purchaseUrl('dev', '../foreign')).toBeNull()
    expect(isPurchaseId('not-a-uuid')).toBe(false)
  })
  it('decorates only owned purchase reads and keeps merchant data and snapshot', () => {
    const row = { id, product_url: 'https://merchant.example/product', unit_price_eur: 10 }
    const result = { group_by: [], rows: [row], snapshot: 'fixture' }
    expect(addPurchaseLinks('query_purchases', {}, result, 'dev')).toEqual({
      ...result, rows: [{ ...row, purchase_url: PURCHASE_APP_ORIGINS.dev + path }]
    })
    expect(row).not.toHaveProperty('purchase_url')
    const grouped = { ...result, group_by: ['year'] }
    expect(addPurchaseLinks('query_purchases', {}, grouped, 'prod')).toBe(grouped)
    expect(addPurchaseLinks('get_management_record', {kind: 'item'}, row, 'prod')).toBe(row)
    expect(addPurchaseLinks('get_management_record', {kind: 'purchase'}, row, 'prod')).toEqual({...row, purchase_url: PURCHASE_APP_ORIGINS.prod + path})
    expect(addPurchaseLinks('commit_import', {}, row, 'prod')).toBe(row)
    expect(addPurchaseLinks('get_management_record', {kind: 'purchase'}, null, 'prod')).toBeNull()
  })
})
describe('safe authentication continuation', () => {
  it('preserves exact purchase and optional internal returnTo', () => {
    const target = path + '?returnTo=%2Fpurchases'
    expect(safeNext(target)).toBe(target)
    expect(new URL(loginPath(target), 'https://boozer.invalid').searchParams.get('next')).toBe(target)
    expect(new URL(authCallbackUrl('https://boozer.invalid', target)).searchParams.get('next')).toBe(target)
    expect(safeNext('/auth/mcp-consent?authorization_id=abc')).toBe('/auth/mcp-consent?authorization_id=abc')
    expect(authCallbackUrl('https://boozer.invalid', null)).toBe('https://boozer.invalid/auth/callback')
  })
  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/%2f%2fevil.example', '/%5cevil.example', '/login', '/auth/signout', '/purchases/../login', '/\n/evil.example'])('rejects unsafe continuation %s', value => {
    expect(safeNext(value)).toBe('/')
  })
})
