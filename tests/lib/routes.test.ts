import { describe, expect, it } from 'vitest'
import { ROUTES, route } from '@/lib/routes'

describe('ROUTES constants', () => {
  it('contains expected top-level route paths', () => {
    expect(ROUTES.home).toBe('/')
    expect(ROUTES.login).toBe('/login')
    expect(ROUTES.purchases).toBe('/purchases')
  })
})

describe('route helpers', () => {
  it('builds purchase edit route with optional returnTo', () => {
    expect(route.purchaseEdit('abc')).toBe('/purchases/abc/edit')
    expect(route.purchaseEdit('abc', '/stores/s1')).toBe('/purchases/abc/edit?returnTo=%2Fstores%2Fs1')
  })

  it('builds purchase new route variants with encoded params', () => {
    expect(route.purchaseNew()).toBe('/purchases/new')
    expect(route.purchaseNew('/items/i1')).toBe('/purchases/new?returnTo=%2Fitems%2Fi1')
    expect(route.purchaseNewWithStore('store 1')).toBe('/purchases/new?store_id=store%201')
    expect(route.purchaseNewWithItem('item/1', '/')).toBe('/purchases/new?item_id=item%2F1&returnTo=%2F')
  })

  it('builds purchase new from wishlist with safe query encoding', () => {
    const url = route.purchaseNewFromWishlist('Jameson Caskmates', 'w-1', '/purchases')
    expect(url).toBe('/purchases/new?name=Jameson%20Caskmates&from_wishlist=w-1&returnTo=%2Fpurchases')
  })

  it('builds query-driven routes with encoded search text', () => {
    expect(route.purchasesWithQuery('oak & vanilla')).toBe('/purchases?q=oak%20%26%20vanilla')
    expect(route.storeDetailWithQuery('s1', 'cheap')).toBe('/stores/s1?q=cheap')
    expect(route.itemDetailWithQuery('i1', 'single malt')).toBe('/items/i1?q=single%20malt')
  })

  it('builds My Bar routes with prefill and return context', () => {
    expect(route.bottle('b1', '/bar?q=gin')).toBe('/bar/b1?returnTo=%2Fbar%3Fq%3Dgin')
    expect(route.bottleNew()).toBe('/bar/new')
    expect(route.bottleNew({ itemId: 'i1', purchaseId: 'p1', returnTo: '/items/i1' }))
      .toBe('/bar/new?item_id=i1&purchase_id=p1&returnTo=%2Fitems%2Fi1')
  })

  it('builds Scout routes that carry only the query to retailers and the context within Boozer', () => {
    expect(route.scout()).toBe('/scout')
    expect(route.scout('Aperol 0.7 l', { wish: 'w-1', returnTo: '/' })).toBe('/scout?q=Aperol+0.7+l&wish=w-1&returnTo=%2F')
  })
})
