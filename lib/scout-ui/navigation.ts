import { QUERY_MIN_LENGTH, type ScoutSearchState } from './stream'

/** Recent searches shown before "Show all". */
export const RECENT_PREVIEW = 3

/**
 * Names the screen Scout returns to, from its safe `returnTo` path. The Wishlist lives on Home,
 * so a search started from a wish returns to "Wishlist".
 */
export function returnLabel(returnTo: string | null, fromWish = false): string | null {
  if (!returnTo) return null
  const path = returnTo.split(/[?#]/)[0]
  if (path === '/') return fromWish ? 'Wishlist' : 'Home'
  if (/^\/purchases\/[^/]+\/edit$/.test(path)) return 'Purchase'
  if (path.startsWith('/purchases')) return 'Purchases'
  if (path.startsWith('/items')) return 'Items'
  if (path.startsWith('/stores')) return 'Stores'
  if (path === '/bar') return 'My Bar'
  if (path.startsWith('/bar/')) return 'Bottle'
  return 'Back'
}

export type SubmitMode = 'search' | 'searching' | 'refresh' | 'disabled'

/**
 * The single submit action of the Scout form, shared by the button and Enter. Only the unedited
 * query of the shown search can be refreshed, so stale text is never searched again by accident.
 */
export function submitMode(input: string, state: Pick<ScoutSearchState, 'query' | 'done'> | null): SubmitMode {
  const query = input.trim()
  if (query.length < QUERY_MIN_LENGTH) return 'disabled'
  if (!state || state.query !== query) return 'search'
  return state.done ? 'refresh' : 'searching'
}
