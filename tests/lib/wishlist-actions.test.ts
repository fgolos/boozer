import { beforeEach, expect, it, vi } from 'vitest'
import { createWishlistEntry, updateWishlistEntry } from '@/lib/actions/wishlist'

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  revalidate: vi.fn(),
  single: vi.fn(),
  maybeSingle: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }))
vi.mock('@/lib/wishlist-server', () => ({ loadWishlistEntries: mocks.load }))
vi.mock('@/lib/neon/server', () => ({
  getUser: async () => ({ id: 'owner' }),
  createClient: async () => ({
    from: () => {
      const query = {
        insert: () => query,
        update: () => query,
        eq: () => query,
        select: () => query,
        single: mocks.single,
        maybeSingle: mocks.maybeSingle,
      }
      return query
    },
  }),
}))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.single.mockResolvedValue({ data: { id: 'id' }, error: null })
  mocks.maybeSingle.mockResolvedValue({ data: { id: 'id' }, error: null })
})

it('returns the server-ordered wishlist after creating or renaming', async () => {
  const sorted = [{ id: 'a', text: 'Apple' }, { id: 'b', text: 'Banana' }]
  mocks.load.mockResolvedValue({ success: true, data: sorted })
  expect(await createWishlistEntry('Banana')).toEqual({ success: true, data: sorted })
  expect(await updateWishlistEntry('id', { text: 'Apple' })).toEqual({ success: true, data: sorted })
  expect(mocks.load).toHaveBeenCalledTimes(2)
})

it('reports a completed save separately when reloading the order fails', async () => {
  mocks.load.mockResolvedValue({ success: false, error: 'Database unavailable' })
  expect(await createWishlistEntry('New')).toEqual({
    success: false,
    saved: true,
    error: 'Item was added, but the wishlist could not be refreshed: Database unavailable. Reload the page.',
  })
  expect(await updateWishlistEntry('id', { text: 'Renamed' })).toEqual({
    success: false,
    saved: true,
    error: 'Item was saved, but the wishlist could not be refreshed: Database unavailable. Reload the page.',
  })
  expect(mocks.revalidate).toHaveBeenCalledWith('/')
})
