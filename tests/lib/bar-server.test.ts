import { describe, expect, it } from 'vitest'
import { loadBarBottles } from '@/lib/bar-server'

type Db = Parameters<typeof loadBarBottles>[0]

/** A Data API stand-in that returns at most three rows per request, like a server-side row cap. */
function cappedDb(rows: { id: string; item_id: string }[], error?: { message: string }) {
  const requests: { itemId?: string; from: number }[] = []
  const db = {
    from: () => {
      const request: { itemId?: string; from: number } = { from: 0 }
      const query = {
        select: () => query,
        eq: (_column: string, value: string) => { request.itemId = value; return query },
        order: () => query,
        range: (from: number) => { request.from = from; return query },
        then: (resolve: (value: unknown) => void) => {
          requests.push(request)
          if (error) return resolve({ data: null, error })
          const matching = rows.filter((row) => !request.itemId || row.item_id === request.itemId)
          resolve({ data: matching.slice(request.from, request.from + 3), error: null })
        },
      }
      return query
    },
  }
  return { db: db as unknown as Db, requests }
}

const rows = Array.from({ length: 8 }, (_, index) => ({ id: `b${index}`, item_id: index % 2 ? 'odd' : 'even' }))

describe('loadBarBottles', () => {
  it('reads every bottle even when each response is capped', async () => {
    const { db, requests } = cappedDb(rows)
    expect((await loadBarBottles(db)).map((bottle) => bottle.id)).toEqual(rows.map((row) => row.id))
    expect(requests.map((request) => request.from)).toEqual([0, 3, 6, 8])
  })

  it('reads one Item page by page', async () => {
    const { db, requests } = cappedDb(rows)
    expect((await loadBarBottles(db, 'odd')).map((bottle) => bottle.id)).toEqual(['b1', 'b3', 'b5', 'b7'])
    expect(requests.every((request) => request.itemId === 'odd')).toBe(true)
  })

  it('fails instead of returning a partial My Bar', async () => {
    const { db } = cappedDb(rows, { message: 'Database unavailable' })
    await expect(loadBarBottles(db)).rejects.toThrow('Could not load My Bar: Database unavailable')
  })
})
