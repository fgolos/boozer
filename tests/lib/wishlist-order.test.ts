import { expect, it } from 'vitest'
import { orderWishlistEntries } from '@/lib/wishlist-order'
import type { WishlistEntry } from '@/lib/types'

it('sorts Unicode titles case-insensitively and breaks equivalent-title ties by ID', () => {
  const titles = [
    ['05', 'žalias'], ['04', 'Zebra'], ['03', 'ąžuolas'], ['02', 'Apple'],
    ['01', 'apple'], ['08', 'Борис'], ['07', 'Аист'], ['06', 'ĄŽUOLAS'],
  ]
  const entries: WishlistEntry[] = titles.map(([id, text]) => ({
    id, text, user_id: 'owner', notes: null, created_at: '', updated_at: '',
  }))
  expect(orderWishlistEntries(entries).map((entry) => entry.id))
    .toEqual(['01', '02', '03', '06', '05', '04', '07', '08'])
})
