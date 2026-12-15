import type { WishlistEntry } from '@/lib/types'

const titleCollator = new Intl.Collator('en', { sensitivity: 'accent' })

export function orderWishlistEntries(entries: WishlistEntry[]) {
  return [...entries].sort((a, b) => {
    const title = titleCollator.compare(a.text, b.text)
    if (title) return title
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}
