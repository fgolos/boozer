import { beforeEach, expect, it, vi } from 'vitest'
import { addBottles, updateBottle } from '@/lib/actions/bar'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('@/lib/neon/server', () => ({
  createClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
  getUser: async () => ({ id: 'owner' }),
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

beforeEach(() => vi.resetAllMocks())

function updateQuery(result: { data: unknown; error: { message: string } | null }) {
  const query = {
    update: vi.fn(() => query),
    eq: vi.fn(() => query),
    select: vi.fn(() => query),
    maybeSingle: vi.fn(async () => result),
  }
  mocks.from.mockReturnValue(query)
  return query
}

it('updates only editable fields of the version the user saw', async () => {
  const query = updateQuery({ data: { id: 'b-1', item_id: 'item' }, error: null })
  const result = await updateBottle('b-1', { status: 'low', item_id: 'other' } as never, 'v1')
  expect(result.success).toBe(true)
  expect(query.update).toHaveBeenCalledWith({ status: 'low' })
  expect(query.eq.mock.calls).toEqual([['id', 'b-1'], ['updated_at', 'v1']])
  expect(mocks.revalidatePath).toHaveBeenCalledWith('/items/item')
})

it('reports a bottle changed elsewhere instead of overwriting it', async () => {
  updateQuery({ data: null, error: null })
  expect(await updateBottle('b-1', { status: 'finished' }, 'stale')).toEqual({
    success: false, error: 'This bottle changed elsewhere. Check its current state and try again.',
  })
  expect(mocks.revalidatePath).not.toHaveBeenCalled()
})

it('turns database rule names into readable messages', async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: { message: 'new row violates check constraint "bar_bottles_gift_check"' } })
  expect(await addBottles({ ids: ['b-1'], item_id: 'item', status: 'sealed', source: 'gift', purchase_id: 'p-1' })).toEqual({
    success: false, error: 'A gift bottle cannot be linked to a purchase.',
  })
  expect(mocks.rpc).toHaveBeenCalledWith('add_bar_bottles', {
    p_ids: ['b-1'], p_bottle: { item_id: 'item', status: 'sealed', source: 'gift', purchase_id: 'p-1', user_id: 'owner' },
  })
})

it('replays saved new-item bottles instead of rejecting the Item they created', async () => {
  const saved = { select: vi.fn(() => saved), in: vi.fn(() => saved), limit: vi.fn(async () => ({ data: [{ id: 'b-1' }], error: null })) }
  mocks.from.mockReturnValue(saved)
  mocks.rpc.mockResolvedValue({ data: { count: 1, item_id: 'item' }, error: null })
  const result = await addBottles({ ids: ['b-1'], new_item_name: 'Bar gin', new_item_category: 'Gin', status: 'sealed', source: 'initial' })
  expect(result).toEqual({ success: true, data: { count: 1, item_id: 'item' } })
  expect(mocks.from.mock.calls).toEqual([['bar_bottles']])
  expect(saved.in).toHaveBeenCalledWith('id', ['b-1'])
})
