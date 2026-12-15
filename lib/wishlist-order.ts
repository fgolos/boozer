import type { WishlistEntry } from '@/lib/types'

export const WISHLIST_LIMIT = 10

export function orderWishlistEntries(entries: WishlistEntry[], editingId: string | null = null) {
  const sorted = [...entries].sort((a, b) => {
    const milliseconds = Date.parse(b.created_at) - Date.parse(a.created_at)
    if (milliseconds) return milliseconds

    // PostgreSQL retains microseconds that Date.parse truncates to milliseconds.
    const submillisecond = (timestamp: string) =>
      (timestamp.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0').slice(3, 6)
    const fraction = submillisecond(b.created_at).localeCompare(submillisecond(a.created_at))
    if (fraction) return fraction
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0
  })

  return sorted.filter((entry, index) => index < WISHLIST_LIMIT || entry.id === editingId)
}
