import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import NewBottleForm from '@/app/bar/new/NewBottleForm'
import BottleForm from '@/app/bar/[id]/BottleForm'
import type { BarBottle, PurchaseOption } from '@/lib/bar'

const jameson = { id: 'item-j', name: 'Jameson', category: 'Whiskey' }
const purchaseOf = (id: string, quantity: number, linked: number): PurchaseOption =>
  ({ id, purchased_at: '2026-01-02', quantity, unit_volume_ml: 700, store: { name: 'Maxima' }, linked })

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  addBottles: vi.fn(),
  updateBottle: vi.fn(),
  getPurchaseOptions: vi.fn(),
  getItemVolumeHistory: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/lib/actions/bar', () => ({
  addBottles: mocks.addBottles,
  updateBottle: mocks.updateBottle,
  getPurchaseOptions: mocks.getPurchaseOptions,
}))
vi.mock('@/lib/actions/items', () => ({ getItemVolumeHistory: mocks.getItemVolumeHistory }))
vi.mock('@/lib/neon/client', () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: jameson }) }) }) }),
  }),
}))
vi.mock('@/components/ItemTypeaheadInput', () => ({
  default: ({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) =>
    <input id={id} value={value} onChange={(e) => onChange(e.target.value)} />,
}))
vi.mock('@/components/CategoryTypeaheadInput', () => ({
  default: ({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) =>
    <input id={id} value={value} onChange={(e) => onChange(e.target.value)} />,
}))

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.getItemVolumeHistory.mockResolvedValue({ success: true, data: { previousVolumes: [700] } })
  mocks.getPurchaseOptions.mockResolvedValue({ success: true, data: [purchaseOf('p-full', 1, 1), purchaseOf('p-1', 3, 1)] })
})

describe('Add Bottle', () => {
  it('adds several gift bottles of a new Item and reuses the same IDs when retrying', async () => {
    const user = userEvent.setup()
    mocks.addBottles.mockResolvedValueOnce({ success: false, error: 'Network failed' }).mockResolvedValueOnce({ success: true, data: { count: 3 } })
    render(<NewBottleForm itemId={null} purchaseId={null} returnTo={null} />)
    await user.type(screen.getByLabelText('Item *'), 'Ardbeg 10')
    await user.type(screen.getByLabelText('Category *'), 'Whisky')
    await user.click(screen.getByRole('button', { name: '3 bottles' }))
    await user.click(screen.getByRole('button', { name: 'Open' }))
    await user.click(screen.getByRole('button', { name: 'Gift' }))
    expect(screen.getByPlaceholderText('e.g. From Anna, birthday')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Add 3 bottles' }))
    expect(screen.getByRole('alert').textContent).toBe('Network failed')
    await user.click(screen.getByRole('button', { name: 'Add 3 bottles' }))
    const [first, second] = mocks.addBottles.mock.calls.map(([input]) => input)
    expect(first.ids).toHaveLength(3)
    expect(second.ids).toEqual(first.ids)
    expect(first).toMatchObject({
      new_item_name: 'Ardbeg 10', new_item_category: 'Whisky', status: 'open', source: 'gift', purchase_id: null, volume_ml: null,
    })
    expect(mocks.push).toHaveBeenCalledWith('/bar')
  })

  it('opens from a purchase with its Item, single known volume and purchase preselected', async () => {
    const user = userEvent.setup()
    mocks.addBottles.mockResolvedValue({ success: true, data: { count: 2 } })
    render(<NewBottleForm itemId="item-j" purchaseId="p-1" returnTo="/purchases/p-1/edit" />)
    await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>('Item *').value).toBe('Jameson'))
    expect(await screen.findByRole('button', { name: '700 mL', pressed: true })).toBeTruthy()
    const select = await screen.findByLabelText<HTMLSelectElement>(/Purchase/)
    await waitFor(() => expect(select.value).toBe('p-1'))
    expect(screen.getByRole<HTMLOptionElement>('option', { name: /1 of 1 linked/ }).disabled).toBe(true)

    await user.click(screen.getByRole('button', { name: '2 bottles' }))
    await user.click(screen.getByRole('button', { name: 'Add 2 bottles' }))
    expect(mocks.addBottles).toHaveBeenCalledWith(expect.objectContaining({ item_id: 'item-j', purchase_id: 'p-1', volume_ml: 700, status: 'sealed', source: 'purchase' }))
    expect(mocks.push).toHaveBeenCalledWith('/purchases/p-1/edit')

    await user.click(screen.getByRole('button', { name: 'Initial stock' }))
    expect(screen.queryByLabelText(/Purchase/)).toBeNull()
  })
})

describe('Bottle detail', () => {
  const bottle: BarBottle = {
    id: 'b-1', user_id: 'owner', item_id: 'item-j', purchase_id: null, volume_ml: 700, status: 'open', source: 'initial',
    opened_at: '2026-01-10', finished_at: null, notes: null, removal_note: null, created_at: '', updated_at: 'v1',
    item: jameson, purchase: null,
  }

  it('finishes a bottle with a date no earlier than opening and saves with the loaded version', async () => {
    const user = userEvent.setup()
    mocks.updateBottle.mockResolvedValue({ success: true, data: bottle })
    render(<BottleForm bottle={bottle} back="/bar?filter=open" />)
    await user.click(screen.getByRole('button', { name: 'Finished' }))
    const finished = screen.getByLabelText<HTMLInputElement>('Finished *')
    expect(finished.value).not.toBe('')
    await user.clear(finished)
    await user.type(finished, '2026-01-05')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByRole('alert').textContent).toBe('The finishing date cannot be before the opening date.')
    expect(mocks.updateBottle).not.toHaveBeenCalled()

    await user.clear(finished)
    await user.type(finished, '2026-01-20')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(mocks.updateBottle).toHaveBeenCalledWith('b-1', expect.objectContaining({
      status: 'finished', opened_at: '2026-01-10', finished_at: '2026-01-20', removal_note: null, purchase_id: null,
    }), 'v1')
    expect(mocks.push).toHaveBeenCalledWith('/bar?filter=open')
  })

  it('restores the saved dates when the original state is chosen again', async () => {
    const user = userEvent.setup()
    render(<BottleForm bottle={bottle} back="/bar" />)
    await user.click(screen.getByRole('button', { name: 'Sealed' }))
    expect(screen.queryByLabelText(/Opened/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Open' }))
    expect(screen.getByLabelText<HTMLInputElement>(/Opened/).value).toBe('2026-01-10')
  })
})
