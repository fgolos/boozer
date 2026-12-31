import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import DashboardPage from '@/app/page'
import type { ShoppingPurchase } from '@/lib/recent-shopping'
import type { WishlistEntry } from '@/lib/types'

const mocks = vi.hoisted(() => ({ pages: vi.fn(), fail: false, purchases: [] as ShoppingPurchase[] }))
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
      let offset = 0
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: () => query,
        range: (from: number) => { offset = from; return query },
        overrideTypes: () => query,
        gt: (_column: string, value: string) => { after = value; return query },
        then: (resolve: (value: { data: WishlistEntry[] | ShoppingPurchase[] | null; error?: { message: string } }) => void) => {
          if (table === 'purchases') return resolve({ data: mocks.purchases.slice(offset, offset + 3) })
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
  mocks.purchases = []
})

it('loads and sorts the complete wishlist across data-fetch batches', async () => {
  const page = await DashboardPage()
  const panel = page.props.children[1].props.children[0]
  const titles = (panel.props.entries as WishlistEntry[]).map((entry) => entry.text)
  expect(titles).toHaveLength(12)
  expect(titles[0]).toBe('Aardvark')
  expect(titles).toContain('Item 09')
  expect(mocks.pages).toHaveBeenCalledTimes(5)
})

it('surfaces wishlist load errors instead of showing an empty list', async () => {
  mocks.fail = true
  await expect(DashboardPage()).rejects.toThrow('Could not load wishlist: Database unavailable')
})

it('includes the entire fifth shopping group even when it spans capped API pages', async () => {
  mocks.purchases = [6, 5, 4, 3, 2, 2, 2, 1].map((day, index) => ({
    id: String(index), store_id: 'store', purchased_at: `2026-01-0${day}`, created_at: `2026-01-0${day}T00:00:00Z`,
    quantity: 2, unit_price_eur: '1.25', unit_volume_ml: null, legacy_name: null,
    store: { name: 'Shop' }, item: { name: `Product ${index}` },
  }))
  const page = await DashboardPage()
  const shopping = renderToStaticMarkup(page.props.children[1].props.children[1])
  expect(shopping).toContain('Last 5 shopping trips')
  expect(shopping).toContain('€17.50')
  expect(shopping).toContain('€7.50')
  expect(shopping).toContain('Product 6')
  expect(shopping).not.toContain('Product 7')
})
