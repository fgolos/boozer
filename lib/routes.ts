import { purchasePath } from '@/supabase/functions/boozer-mcp/purchase-links'

export const ROUTES = {
  home: '/',
  login: '/login',
  purchases: '/purchases',
  purchasesNew: '/purchases/new',
  stores: '/stores',
  storesNew: '/stores/new',
  items: '/items',
  itemsNew: '/items/new',
  authCallback: '/auth/callback',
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
  homeWithQuery: (q: string) => `${ROUTES.home}?q=${encodeURIComponent(q)}`,
  purchaseNew: (returnTo?: string) => withReturnTo(ROUTES.purchasesNew, returnTo),
  purchaseNewWithStore: (storeId: string, returnTo?: string) => withReturnTo(`${ROUTES.purchasesNew}?store_id=${encodeURIComponent(storeId)}`, returnTo),
  purchaseNewWithItem: (itemId: string, returnTo?: string) => withReturnTo(`${ROUTES.purchasesNew}?item_id=${encodeURIComponent(itemId)}`, returnTo),
  purchaseNewFromWishlist: (name: string, wishlistId: string, returnTo?: string) => withReturnTo(`${ROUTES.purchasesNew}?name=${encodeURIComponent(name)}&from_wishlist=${encodeURIComponent(wishlistId)}`, returnTo),
  purchasesWithQuery: (q: string) => `${ROUTES.purchases}?q=${encodeURIComponent(q)}`,
  storeDetailWithQuery: (storeId: string, q: string, returnTo?: string) => withReturnTo(`${ROUTES.stores}/${storeId}?q=${encodeURIComponent(q)}`, returnTo),
  itemDetailWithQuery: (itemId: string, q: string, returnTo?: string) => withReturnTo(`${ROUTES.items}/${itemId}?q=${encodeURIComponent(q)}`, returnTo),
}
