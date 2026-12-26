import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPurchase, updatePurchase } from '@/lib/actions/purchases'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  getUser: vi.fn(),
  revalidatePath: vi.fn(),
}))
vi.mock('@/lib/neon/server', () => ({
  createClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
  getUser: mocks.getUser,
}))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }))

it('rejects a duplicate inline item before creating even the store', async () => {
  mocks.getUser.mockResolvedValue({ id: 'owner' })
  const query = {
    select: () => query,
    eq: () => query,
    ilike: async () => ({ data: [{ id: 'one', name: 'Campari Bitter' }] }),
  }
  mocks.from.mockReturnValue(query)
  const result = await createPurchase({
    purchased_at: '2026-12-27', quantity: 1, unit_price_eur: 20,
    new_item_name: ' campari   BITTER ', new_item_category: 'Aperitif', new_store_name: 'New Store',
  })
  expect(result).toMatchObject({ success: false, error: expect.stringContaining('already exists') })
  expect(mocks.from.mock.calls).toEqual([['items']])
})

describe('updatePurchase', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.getUser.mockResolvedValue({ id: 'owner' })
  })

  it('submits inline creation and the edit version in one atomic request', async () => {
    const purchase = { id: 'purchase', store_id: 'store', item_id: 'item' }
    mocks.rpc.mockResolvedValue({ data: purchase, error: null })
    const updates = { new_store_name: 'Store', new_item_name: 'Item', new_item_category: 'Category' }
    const result = await updatePurchase('purchase', updates, '2026-01-01T00:00:00Z')
    expect(mocks.rpc).toHaveBeenCalledOnce()
    expect(mocks.rpc).toHaveBeenCalledWith('update_purchase_atomic', {
      p_id: 'purchase', p_updates: updates, p_expected_updated_at: '2026-01-01T00:00:00Z',
    })
    expect(result).toEqual({ success: true, data: purchase })
    expect(mocks.revalidatePath).toHaveBeenCalled()
  })

  it('reports a conflict without revalidating and surfaces database errors', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null })
    const conflict = await updatePurchase('purchase', { new_item_name: 'Item' }, 'stale')
    expect(conflict.success).toBe(false)
    if (!conflict.success) expect(conflict.error).toContain('changed or was deleted')
    expect(mocks.revalidatePath).not.toHaveBeenCalled()

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'Database failed' } })
    expect(await updatePurchase('purchase', {})).toEqual({ success: false, error: 'Database failed' })
  })
})
