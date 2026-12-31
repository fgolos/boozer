import { describe, expect, it } from 'vitest'
import { groupBar, statusChange, statusSummary, type BarBottle, type BottleStatus } from '@/lib/bar'

let next = 0
function bottle(name: string, category: string, status: BottleStatus, overrides: Partial<BarBottle> = {}): BarBottle {
  next++
  return {
    id: `b${String(next).padStart(2, '0')}`,
    user_id: 'owner',
    item_id: name,
    purchase_id: null,
    volume_ml: 700,
    status,
    source: 'initial',
    opened_at: status === 'sealed' ? null : '2026-01-01',
    finished_at: status === 'finished' ? '2026-02-01' : null,
    notes: null,
    removal_note: null,
    created_at: `2026-01-01T00:00:${String(next).padStart(2, '0')}Z`,
    updated_at: '2026-01-01T00:00:00Z',
    item: { id: name, name, category },
    purchase: null,
    ...overrides,
  }
}

const empty = { status: 'sealed' as const, opened_at: null, finished_at: null, removal_note: null }

describe('statusChange', () => {
  it('follows the action dates without inventing an unknown opening date', () => {
    expect(statusChange(empty, 'open', '2026-05-10')).toEqual({ status: 'open', opened_at: '2026-05-10', finished_at: null, removal_note: null })
    expect(statusChange({ ...empty, status: 'open', opened_at: '2026-04-01' }, 'open', '2026-05-10').opened_at).toBe('2026-04-01')
    expect(statusChange(empty, 'low', '2026-05-10').opened_at).toBeNull()
    expect(statusChange(empty, 'finished', '2026-05-10')).toEqual({ status: 'finished', opened_at: null, finished_at: '2026-05-10', removal_note: null })
    expect(statusChange({ ...empty, status: 'low', opened_at: '2026-06-01' }, 'finished', '2026-05-10').finished_at).toBe('2026-06-01')
  })

  it('keeps an unknown opening date unknown when correcting a bottle back to Open', () => {
    for (const status of ['low', 'finished', 'removed'] as const) {
      expect(statusChange({ ...empty, status }, 'open', '2026-05-10').opened_at).toBeNull()
      expect(statusChange({ ...empty, status, opened_at: '2026-04-01' }, 'open', '2026-05-10').opened_at).toBe('2026-04-01')
    }
  })

  it('clears dates on Sealed and stores a trimmed optional removal reason', () => {
    const open = { status: 'finished' as const, opened_at: '2026-04-01', finished_at: '2026-05-01', removal_note: null }
    expect(statusChange(open, 'sealed', '2026-05-10')).toEqual(empty)
    expect(statusChange(open, 'removed', '2026-05-10', '  broken  ')).toEqual({ status: 'removed', opened_at: '2026-04-01', finished_at: null, removal_note: 'broken' })
    expect(statusChange(open, 'removed', '2026-05-10', '   ').removal_note).toBeNull()
  })
})

describe('groupBar', () => {
  const bottles = [
    bottle('Tanqueray', 'Gin', 'sealed'),
    bottle('Tanqueray', 'Gin', 'open'),
    bottle('Aperol', 'Bitter', 'low'),
    bottle('Bombay', 'Gin', 'finished'),
    bottle('Campari', 'Bitter', 'removed'),
    bottle('Campari', 'Bitter', 'finished'),
  ]
  const shape = (filter: Parameters<typeof groupBar>[1], query?: string, keep?: Set<string>) =>
    groupBar(bottles, filter, query, keep).map(({ category, items }) => [category, items.map(({ item, bottles }) => [item.name, bottles.map((b) => b.status)])])

  it('shows active bottles by category and Item A-Z with open bottles first', () => {
    expect(shape('active')).toEqual([
      ['Bitter', [['Aperol', ['low']]]],
      ['Gin', [['Tanqueray', ['open', 'sealed']]]],
    ])
    expect(shape('sealed')).toEqual([['Gin', [['Tanqueray', ['sealed']]]]])
  })

  it('lists only previously tracked Items without an active bottle as out of stock', () => {
    expect(shape('out')).toEqual([
      ['Bitter', [['Campari', ['finished', 'removed']]]],
      ['Gin', [['Bombay', ['finished']]]],
    ])
  })

  it('matches every search word against name and category, ignoring accents', () => {
    expect(shape('active', 'gín tanq')).toEqual([['Gin', [['Tanqueray', ['open', 'sealed']]]]])
    expect(shape('active', 'bitter gin')).toEqual([])
  })

  it('keeps a just-changed bottle visible after it leaves the filter', () => {
    const finished = bottles.map((b) => b.item.name === 'Aperol' ? { ...b, status: 'finished' as const } : b)
    const aperol = finished.find((b) => b.item.name === 'Aperol')!
    expect(groupBar(finished, 'active')[0].items.map(({ item }) => item.name)).toEqual(['Tanqueray'])
    expect(groupBar(finished, 'active', '', new Set([aperol.id]))[0].items[0].bottles).toEqual([aperol])
  })
})

describe('statusSummary', () => {
  it('counts states in list order', () => {
    expect(statusSummary([{ status: 'sealed' }, { status: 'open' }, { status: 'sealed' }])).toEqual([
      { status: 'open', count: 1 },
      { status: 'sealed', count: 2 },
    ])
  })
})
