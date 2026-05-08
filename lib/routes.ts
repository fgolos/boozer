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
  purchaseEdit: (id: string, returnTo?: string) => withReturnTo(`${ROUTES.purchases}/${id}/edit`, returnTo),
  storeDetail: (id: string) => `${ROUTES.stores}/${id}`,
  itemDetail: (id: string) => `${ROUTES.items}/${id}`,
  homeWithQuery: (q: string) => `${ROUTES.home}?q=${encodeURIComponent(q)}`,
  purchaseNew: (returnTo?: string) => withReturnTo(ROUTES.purchasesNew, returnTo),
  purchaseNewWithStore: (storeId: string, returnTo?: string) => withReturnTo(`${ROUTES.purchasesNew}?store_id=${encodeURIComponent(storeId)}`, returnTo),
  purchaseNewWithItem: (itemId: string, returnTo?: string) => withReturnTo(`${ROUTES.purchasesNew}?item_id=${encodeURIComponent(itemId)}`, returnTo),
  purchaseNewFromWishlist: (name: string, wishlistId: string, returnTo?: string) => withReturnTo(`${ROUTES.purchasesNew}?name=${encodeURIComponent(name)}&from_wishlist=${encodeURIComponent(wishlistId)}`, returnTo),
  purchasesWithQuery: (q: string) => `${ROUTES.purchases}?q=${encodeURIComponent(q)}`,
  storeDetailWithQuery: (storeId: string, q: string) => `${route.storeDetail(storeId)}?q=${encodeURIComponent(q)}`,
  itemDetailWithQuery: (itemId: string, q: string) => `${route.itemDetail(itemId)}?q=${encodeURIComponent(q)}`,
}
