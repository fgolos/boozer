import { expect, it, vi } from 'vitest'
import DashboardPage from '@/app/page'

const { order, limit } = vi.hoisted(() => ({ order: vi.fn(), limit: vi.fn() }))

vi.mock('@/lib/neon/server', () => ({
  getUser: async () => ({ id: 'owner' }),
  createClient: async () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        order: (column: string, options: { ascending: boolean }) => {
          if (table === 'wishlist_entries') order(column, options)
          return query
        },
        limit: (count: number) => {
          if (table === 'wishlist_entries') limit(count)
          return query
        },
        then: (resolve: (value: { data: [] }) => void) => resolve({ data: [] }),
      }
      return query
    },
  }),
}))

it('queries the newest wishlist entries with a deterministic tie-breaker', async () => {
  await DashboardPage()
  expect(order.mock.calls).toEqual([
    ['created_at', { ascending: false }],
    ['id', { ascending: false }],
  ])
  expect(limit).toHaveBeenCalledWith(10)
})
