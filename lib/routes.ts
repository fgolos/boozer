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

export const route = {
  purchaseEdit: (id: string) => `${ROUTES.purchases}/${id}/edit`,
  storeDetail: (id: string) => `${ROUTES.stores}/${id}`,
  itemDetail: (id: string) => `${ROUTES.items}/${id}`,
  homeWithQuery: (q: string) => `${ROUTES.home}?q=${encodeURIComponent(q)}`,
  purchaseNewWithStore: (storeId: string) => `${ROUTES.purchasesNew}?store_id=${encodeURIComponent(storeId)}`,
  purchaseNewWithItem: (itemId: string) => `${ROUTES.purchasesNew}?item_id=${encodeURIComponent(itemId)}`,
  purchaseNewFromWishlist: (name: string, wishlistId: string) => `${ROUTES.purchasesNew}?name=${encodeURIComponent(name)}&from_wishlist=${encodeURIComponent(wishlistId)}`,
  purchasesWithQuery: (q: string) => `${ROUTES.purchases}?q=${encodeURIComponent(q)}`,
  storeDetailWithQuery: (storeId: string, q: string) => `${route.storeDetail(storeId)}?q=${encodeURIComponent(q)}`,
  itemDetailWithQuery: (itemId: string, q: string) => `${route.itemDetail(itemId)}?q=${encodeURIComponent(q)}`,
}
