import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BarList from '@/app/bar/BarList'
import type { BarBottle } from '@/lib/bar'

const mocks = vi.hoisted(() => ({ updateBottle: vi.fn(), refresh: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/actions/bar', () => ({ updateBottle: mocks.updateBottle }))

const jameson = { id: 'item-j', name: 'Jameson', category: 'Whiskey' }
const campari = { id: 'item-c', name: 'Campari', category: 'Aperitif' }

function bottle(id: string, item: BarBottle['item'], fields: Partial<BarBottle> = {}): BarBottle {
  return {
    id, user_id: 'owner', item_id: item.id, purchase_id: null, volume_ml: 700, status: 'sealed', source: 'initial',
    opened_at: null, finished_at: null, notes: null, removal_note: null,
    created_at: `2026-01-0${id.slice(-1)}T00:00:00Z`, updated_at: `v-${id}`, item, purchase: null, ...fields,
  }
}

const bottles = [
  bottle('b1', jameson, { status: 'open', opened_at: '2026-01-10' }),
  bottle('b2', jameson),
  bottle('b3', campari),
  bottle('b4', campari, { status: 'finished', opened_at: '2026-01-01', finished_at: '2026-01-05' }),
]

beforeEach(() => {
  mocks.updateBottle.mockReset()
  mocks.refresh.mockReset()
})

describe('My Bar list', () => {
  it('groups active bottles by category and Item, and lists finished Items under Out of stock', async () => {
    const user = userEvent.setup()
    render(<BarList bottles={[...bottles, bottle('b5', { id: 'item-g', name: 'Tanqueray', category: 'Gin' }, { status: 'removed' })]} />)
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Aperitif', 'Whiskey'])
    expect(screen.getByText('3 bottles in stock')).toBeTruthy()
    const group = screen.getByRole('button', { name: /Jameson/ })
    expect(group.getAttribute('aria-expanded')).toBe('false')
    expect(group.textContent).toContain('1 open')
    expect(group.textContent).toContain('1 sealed')
    await user.click(group)
    expect(screen.getByRole('button', { name: /^Mark low: Jameson, Open/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Open: Jameson, Sealed/ })).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Out of stock' }))
    expect(screen.queryByText('Campari')).toBeNull()
    expect(screen.getByText('Tanqueray')).toBeTruthy()
    expect(window.location.search).toBe('?filter=out')
  })

  it('applies a quick action once, keeps the changed bottle in the filtered list, and undoes it with the new version', async () => {
    const user = userEvent.setup()
    let resolve!: (value: unknown) => void
    mocks.updateBottle.mockReturnValueOnce(new Promise((r) => { resolve = r }))
    render(<BarList bottles={bottles} />)
    await user.click(screen.getByRole('button', { name: 'Sealed' }))
    const open = screen.getByRole('button', { name: 'Open: Campari' })
    await user.click(open)
    await user.click(open)
    expect(mocks.updateBottle).toHaveBeenCalledOnce()
    expect(mocks.updateBottle).toHaveBeenCalledWith('b3', expect.objectContaining({ status: 'open', opened_at: expect.any(String) }), 'v-b3')

    await act(async () => resolve({ success: true, data: { ...bottles[2], status: 'open', opened_at: '2026-02-01', updated_at: 'v-b3-2' } }))
    expect(screen.getByRole('status').textContent).toContain('Campari: Open')
    expect(screen.getByRole('button', { name: /^Mark low: Campari/ })).toBeTruthy()

    mocks.updateBottle.mockResolvedValueOnce({ success: true, data: bottles[2] })
    await user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }))
    expect(mocks.updateBottle).toHaveBeenLastCalledWith('b3', { status: 'sealed', opened_at: null, finished_at: null, removal_note: null }, 'v-b3-2')
  })

  it('asks for an optional reason before removing and reports a conflict', async () => {
    const user = userEvent.setup()
    mocks.updateBottle.mockResolvedValueOnce({ success: false, error: 'This bottle changed elsewhere. Check its current state and try again.' })
    render(<BarList bottles={bottles} />)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Change state: Campari' }), 'removed')
    expect(mocks.updateBottle).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Reason for removing (optional)'), ' Broken ')
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(mocks.updateBottle).toHaveBeenCalledWith('b3', { status: 'removed', opened_at: null, finished_at: null, removal_note: 'Broken' }, 'v-b3')
    expect((await screen.findByRole('alert')).textContent).toContain('This bottle changed elsewhere')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('offers a first bottle when My Bar is empty', () => {
    render(<BarList bottles={[]} />)
    expect(screen.getByText('My Bar is empty')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Add bottle' }).getAttribute('href')).toBe('/bar/new?returnTo=%2Fbar')
  })
})
