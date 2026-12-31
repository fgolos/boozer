import { describe, expect, it } from 'vitest'
import { addPurchaseLinks, purchaseUrl, purchaseEnvironment, PURCHASE_APP_ORIGINS, isPurchaseId } from '@/lib/mcp/purchase-links'
import { safeNext, loginPath } from '@/lib/auth-next'

const id = '12345678-1234-1234-1234-123456789abc'
const path = '/purchases/' + id + '/edit'
describe('purchase links', () => {
  it('uses the pinned environment and rejects invalid identities', () => {
    const prod = 'https://prod.neon.example/rest/v1'
    const dev = 'https://ep-plain-credit-bgvmb85k.apirest.c-9.eu-central-1.aws.neon.tech/neondb/rest/v1'
    expect(purchaseEnvironment(prod, prod)).toBe('prod')
    expect(purchaseEnvironment(dev, prod)).toBe('dev')
    expect(purchaseEnvironment(dev, dev)).toBe('dev')
    expect(purchaseEnvironment('https://other.example', prod)).toBeNull()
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
  it('links My Bar bottles to their exact purchase only', () => {
    const linked = { id: 'b1', status: 'sealed', purchase_id: id }
    const gift = { id: 'b2', status: 'open', purchase_id: null }
    const result = { status: 'active', items: [{ item_id: 'i1', bottles: [linked, gift] }, { item_id: 'i2', bottles: [] }] }
    expect(addPurchaseLinks('get_bar_inventory', {}, result, 'dev')).toEqual({
      ...result, items: [{ item_id: 'i1', bottles: [{ ...linked, purchase_url: PURCHASE_APP_ORIGINS.dev + path }, gift] }, { item_id: 'i2', bottles: [] }],
    })
    expect(addPurchaseLinks('get_management_record', {kind: 'bottle'}, linked, 'dev')).toBe(linked)
  })
})
describe('safe authentication continuation', () => {
  it('preserves exact purchase and optional internal returnTo', () => {
    const target = path + '?returnTo=%2Fpurchases'
    expect(safeNext(target)).toBe(target)
    expect(new URL(loginPath(target), 'https://boozer.invalid').searchParams.get('next')).toBe(target)
    expect(safeNext('/auth/mcp-consent?authorization_id=abc')).toBe('/auth/mcp-consent?authorization_id=abc')
  })
  it('returns to a Scout search after signing in', () => {
    const target = '/scout?q=Aperol%200.7%20l&returnTo=%2F'
    expect(new URL(loginPath(target), 'https://boozer.invalid').searchParams.get('next')).toBe(target)
    expect(safeNext('/scouting')).toBe('/')
  })
  it('returns to My Bar and its bottles after signing in', () => {
    expect(safeNext('/bar?filter=low')).toBe('/bar?filter=low')
    expect(safeNext('/bar/abc?returnTo=%2Fbar')).toBe('/bar/abc?returnTo=%2Fbar')
    expect(safeNext('/barn')).toBe('/')
  })
  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/%2f%2fevil.example', '/%5cevil.example', '/login', '/auth/signout', '/purchases/../login', '/\n/evil.example'])('rejects unsafe continuation %s', value => {
    expect(safeNext(value)).toBe('/')
  })
})
