import { beforeEach, expect, it, vi } from 'vitest'
import DashboardPage from '@/app/page'
import type { WishlistEntry } from '@/lib/types'

const mocks = vi.hoisted(() => ({ pages: vi.fn(), fail: false }))
const entries: WishlistEntry[] = Array.from({ length: 12 }, (_, index) => ({
  id: String(index).padStart(2, '0'),
  user_id: 'owner',
  text: index === 11 ? 'Aardvark' : `Item ${String(index).padStart(2, '0')}`,
  notes: null,
  created_at: '2026-01-01',
  updated_at: '2026-01-01',
}))

vi.mock('@/lib/neon/server', () => ({
  getUser: async () => ({ id: 'owner' }),
  createClient: async () => ({
    from: (table: string) => {
      let after = ''
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => query,
        gt: (_column: string, value: string) => { after = value; return query },
        then: (resolve: (value: { data: WishlistEntry[] | null; error?: { message: string } }) => void) => {
          if (table !== 'wishlist_entries') return resolve({ data: [] })
          mocks.pages(after)
          if (mocks.fail) return resolve({ data: null, error: { message: 'Database unavailable' } })
          return resolve({ data: entries.filter((entry) => entry.id > after).slice(0, 3) })
        },
      }
      return query
    },
  }),
}))

beforeEach(() => {
  mocks.pages.mockClear()
  mocks.fail = false
})

it('loads every page and sorts before the dashboard applies its ten-item limit', async () => {
  const page = await DashboardPage()
  const panel = page.props.children[1].props.children[1]
  const titles = (panel.props.entries as WishlistEntry[]).map((entry) => entry.text)
  expect(titles).toHaveLength(12)
  expect(titles[0]).toBe('Aardvark')
  expect(titles.slice(0, 10)).not.toContain('Item 09')
  expect(mocks.pages).toHaveBeenCalledTimes(5)
})

it('surfaces wishlist load errors instead of showing an empty list', async () => {
  mocks.fail = true
  await expect(DashboardPage()).rejects.toThrow('Could not load wishlist: Database unavailable')
})
