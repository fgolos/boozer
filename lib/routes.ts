import { purchasePath } from '@/lib/mcp/purchase-links'

export const ROUTES = {
  home: '/',
  login: '/login',
  bar: '/bar',
  barNew: '/bar/new',
  purchases: '/purchases',
  purchasesNew: '/purchases/new',
  stores: '/stores',
  storesNew: '/stores/new',
  items: '/items',
  scout: '/scout',
  itemsNew: '/items/new',
  authSignout: '/auth/signout',
} as const

const withReturnTo = (url: string, returnTo?: string) =>
  returnTo ? `${url}${url.includes('?') ? '&' : '?'}returnTo=${encodeURIComponent(returnTo)}` : url

export const route = {
  purchaseEdit: (id: string, returnTo?: string) => withReturnTo(purchasePath(id), returnTo),
  storeNew: (returnTo?: string) => withReturnTo(ROUTES.storesNew, returnTo),
  itemNew: (returnTo?: string) => withReturnTo(ROUTES.itemsNew, returnTo),
  storeDetail: (id: string, returnTo?: string) => withReturnTo(`${ROUTES.stores}/${id}`, returnTo),
  itemDetail: (id: string, returnTo?: string) => withReturnTo(`${ROUTES.items}/${id}`, returnTo),
  bottle: (id: string, returnTo?: string) => withReturnTo(`${ROUTES.bar}/${encodeURIComponent(id)}`, returnTo),
  bottleNew: ({ itemId, purchaseId, returnTo }: { itemId?: string; purchaseId?: string; returnTo?: string } = {}) => {
    const params = new URLSearchParams()
    if (itemId) params.set('item_id', itemId)
    if (purchaseId) params.set('purchase_id', purchaseId)
    if (returnTo) params.set('returnTo', returnTo)
    return params.size ? `${ROUTES.barNew}?${params}` : ROUTES.barNew
  },
  purchaseNew: (returnTo?: string) => withReturnTo(ROUTES.purchasesNew, returnTo),
  purchaseNewWithStore: (storeId: string, returnTo?: string) => withReturnTo(`${ROUTES.purchasesNew}?store_id=${encodeURIComponent(storeId)}`, returnTo),
  purchaseNewWithItem: (itemId: string, returnTo?: string) => withReturnTo(`${ROUTES.purchasesNew}?item_id=${encodeURIComponent(itemId)}`, returnTo),
  purchaseNewFromWishlist: (name: string, wishlistId: string, returnTo?: string) => withReturnTo(`${ROUTES.purchasesNew}?name=${encodeURIComponent(name)}&from_wishlist=${encodeURIComponent(wishlistId)}`, returnTo),
  purchasesWithQuery: (q: string) => `${ROUTES.purchases}?q=${encodeURIComponent(q)}`,
  storeDetailWithQuery: (storeId: string, q: string, returnTo?: string) => withReturnTo(`${ROUTES.stores}/${storeId}?q=${encodeURIComponent(q)}`, returnTo),
  /** Only the product query reaches retailers; `wish` and `returnTo` stay inside Boozer. */
  scout: (q?: string, { wish, returnTo }: { wish?: string; returnTo?: string } = {}) => {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (wish) params.set('wish', wish)
    if (returnTo) params.set('returnTo', returnTo)
    return params.size > 0 ? `${ROUTES.scout}?${params}` : ROUTES.scout
  },
  itemDetailWithQuery: (itemId: string, q: string, returnTo?: string) => withReturnTo(`${ROUTES.items}/${itemId}?q=${encodeURIComponent(q)}`, returnTo),
}
