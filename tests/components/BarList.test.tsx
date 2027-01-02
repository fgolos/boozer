import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BarList from '@/app/bar/BarList'
import { localDate, type BarBottle } from '@/lib/bar'

const mocks = vi.hoisted(() => ({ updateBottle: vi.fn(), getBottle: vi.fn() }))

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/actions/bar', () => ({ updateBottle: mocks.updateBottle, getBottle: mocks.getBottle }))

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
  mocks.getBottle.mockReset()
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/bar')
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
    expect(screen.getByText('1 item out of stock')).toBeTruthy()
    expect(window.location.search).toBe('?filter=out')
  })

  it('applies a quick action once, keeps the changed bottle in the filtered list, and undoes it with the new version', async () => {
    const user = userEvent.setup()
    let resolve!: (value: unknown) => void
    mocks.updateBottle.mockReturnValueOnce(new Promise((r) => { resolve = r }))
    render(<BarList bottles={bottles} />)
    await user.click(screen.getByRole('button', { name: 'Sealed' }))
    expect(screen.getByText('2 of 3 bottles in stock')).toBeTruthy()
    const open = screen.getByRole('button', { name: 'Open: Campari' })
    await user.click(open)
    await user.click(open)
    expect(mocks.updateBottle).toHaveBeenCalledOnce()
    expect(mocks.updateBottle).toHaveBeenCalledWith('b3', expect.objectContaining({ status: 'open', opened_at: expect.any(String) }), 'v-b3')

    await act(async () => resolve({ success: true, data: { ...bottles[2], status: 'open', opened_at: '2026-02-01', updated_at: 'v-b3-2' } }))
    expect(screen.getByRole('status').textContent).toContain('Campari: Open')
    expect(screen.getByRole('button', { name: /^Mark low: Campari/ })).toBeTruthy()
    expect(screen.getByText('1 of 3 bottles in stock')).toBeTruthy()

    mocks.updateBottle.mockResolvedValueOnce({ success: true, data: bottles[2] })
    await user.click(within(screen.getByRole('status')).getByRole('button', { name: 'Undo' }))
    expect(mocks.updateBottle).toHaveBeenLastCalledWith('b3', { status: 'sealed', opened_at: null, finished_at: null, removal_note: null }, 'v-b3-2')
    expect(screen.getByText('2 of 3 bottles in stock')).toBeTruthy()
  })

  it('counts only matching stock while keeping changed rows visible for Undo', async () => {
    const user = userEvent.setup()
    const removed = { ...bottles[2], status: 'removed' as const, updated_at: 'v-b3-2' }
    mocks.updateBottle.mockResolvedValueOnce({ success: true, data: removed })
    render(<BarList bottles={bottles.slice(0, 3)} />)
    await user.type(screen.getByRole('searchbox'), 'campari')
    await user.click(screen.getByRole('button', { name: 'Change state: Campari' }))
    await user.click(screen.getByRole('menuitem', { name: 'Remove…' }))
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.getByText('Campari')).toBeTruthy()
    expect(screen.getByText('0 of 2 bottles in stock')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Out of stock' }))
    expect(screen.getByText('1 item out of stock')).toBeTruthy()
    mocks.updateBottle.mockResolvedValueOnce({ success: true, data: bottles[2] })
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: 'Open: Campari' })).toBeTruthy()
    expect(screen.getByText('0 items out of stock')).toBeTruthy()
  })

  it('changes any other state from an accessible menu that returns focus to its button', async () => {
    const user = userEvent.setup()
    mocks.updateBottle.mockResolvedValueOnce({ success: true, data: { ...bottles[2], status: 'low', updated_at: 'v-b3-2' } })
    render(<BarList bottles={bottles} />)
    const trigger = screen.getByRole('button', { name: 'Change state: Campari' })
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')

    await user.click(trigger)
    const menu = screen.getByRole('menu', { name: 'Change state: Campari' })
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Open', 'Low', 'Finished', 'Remove…'])
    expect(document.activeElement?.textContent).toBe('Open')
    await user.keyboard('{ArrowUp}')
    expect(document.activeElement?.textContent).toBe('Remove…')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(trigger)

    await user.keyboard('{Enter}')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(mocks.updateBottle).toHaveBeenCalledWith('b3', { status: 'low', opened_at: null, finished_at: null, removal_note: null }, 'v-b3')
    expect(screen.queryByRole('menu')).toBeNull()
    expect((await screen.findByRole('status')).textContent).toContain('Campari: Low')
  })

  it('opens a single search match even after its group was collapsed', async () => {
    const user = userEvent.setup()
    render(<BarList bottles={bottles} />)
    const group = screen.getByRole('button', { name: /^Jameson/ })
    if (group.getAttribute('aria-expanded') === 'true') await user.click(group)
    expect(group.getAttribute('aria-expanded')).toBe('false')

    await user.type(screen.getByRole('searchbox', { name: 'Search My Bar by name or category' }), 'jame')
    expect(group.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('2 of 3 bottles in stock')).toBeTruthy()
    await user.click(group)
    expect(group.getAttribute('aria-expanded')).toBe('false')
    await user.type(screen.getByRole('searchbox'), 's')
    expect(group.getAttribute('aria-expanded')).toBe('true')
  })

  it('asks for an optional reason before removing, and retries a conflict from the stored bottle', async () => {
    const user = userEvent.setup()
    mocks.updateBottle.mockResolvedValueOnce({ success: false, error: 'This bottle changed elsewhere. Check its current state and try again.' })
    mocks.getBottle.mockResolvedValueOnce({ success: true, data: { ...bottles[2], status: 'open', opened_at: '2026-02-01', updated_at: 'v-b3-9' } })
    render(<BarList bottles={bottles} />)
    await user.click(screen.getByRole('button', { name: 'Change state: Campari' }))
    await user.click(screen.getByRole('menuitem', { name: 'Remove…' }))
    expect(mocks.updateBottle).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Reason for removing (optional)'), ' Broken ')
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(mocks.updateBottle).toHaveBeenCalledWith('b3', { status: 'removed', opened_at: null, finished_at: null, removal_note: 'Broken' }, 'v-b3')
    expect((await screen.findByRole('alert')).textContent).toContain('This bottle changed elsewhere')
    expect(mocks.getBottle).toHaveBeenCalledWith('b3')
    expect(screen.getByRole('button', { name: 'Mark low: Campari' })).toBeTruthy()

    mocks.updateBottle.mockResolvedValueOnce({ success: true, data: { ...bottles[2], status: 'removed', removal_note: 'Broken', updated_at: 'v-b3-10' } })
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(mocks.updateBottle).toHaveBeenLastCalledWith('b3', { status: 'removed', opened_at: '2026-02-01', finished_at: null, removal_note: 'Broken' }, 'v-b3-9')
    expect((await screen.findByRole('status')).textContent).toContain('Campari: Removed')
    expect(screen.queryByLabelText('Reason for removing (optional)')).toBeNull()
  })

  it('keeps a change that saved before its response was lost', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.updateBottle.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    mocks.getBottle.mockResolvedValueOnce({ success: true, data: { ...bottles[2], status: 'open', opened_at: localDate(), updated_at: 'v-b3-2' } })
    render(<BarList bottles={bottles} />)
    await user.click(screen.getByRole('button', { name: 'Open: Campari' }))
    expect((await screen.findByRole('status')).textContent).toContain('Campari: Open')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Mark low: Campari' }).disabled).toBe(false)
  })

  it('requires a successful read after losing both responses, then offers Undo without repeating the write', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.updateBottle.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    mocks.getBottle.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    render(<BarList bottles={bottles} />)
    await user.click(screen.getByRole('button', { name: 'Open: Campari' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Could not confirm the change')
    expect(screen.queryByRole('button', { name: 'Open: Campari' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Change state: Campari' })).toBeNull()

    const reload = screen.getByRole<HTMLButtonElement>('button', { name: 'Reload: Campari' })
    mocks.getBottle.mockResolvedValueOnce({ success: false, error: 'Still offline' })
    await user.click(reload)
    expect(screen.getByRole('alert').textContent).toContain('Still offline')
    expect(reload.disabled).toBe(false)

    mocks.getBottle.mockResolvedValueOnce({ success: true, data: { ...bottles[2], status: 'open', opened_at: localDate(), updated_at: 'v-b3-2' } })
    await user.click(reload)
    expect(mocks.getBottle).toHaveBeenCalledTimes(3)
    expect(mocks.updateBottle).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Mark low: Campari' })).toBeTruthy()
    mocks.updateBottle.mockResolvedValueOnce({ success: true, data: bottles[2] })
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(mocks.updateBottle).toHaveBeenLastCalledWith('b3', expect.objectContaining({ status: 'sealed' }), 'v-b3-2')
  })

  it('reconciles an unconfirmed removal before allowing a new submission with the saved dates and version', async () => {
    const user = userEvent.setup()
    mocks.updateBottle.mockResolvedValueOnce({ success: false, error: 'Write interrupted' })
    mocks.getBottle.mockResolvedValueOnce({ success: false, error: 'Offline' })
    render(<BarList bottles={bottles} />)
    await user.click(screen.getByRole('button', { name: 'Change state: Campari' }))
    await user.click(screen.getByRole('menuitem', { name: 'Remove…' }))
    await user.type(screen.getByLabelText('Reason for removing (optional)'), 'Broken')
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    mocks.getBottle.mockResolvedValueOnce({ success: true, data: { ...bottles[2], status: 'open', opened_at: '2026-02-01', updated_at: 'v-b3-9' } })
    await user.click(screen.getByRole('button', { name: 'Reload: Campari' }))
    expect(mocks.updateBottle).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Mark low: Campari' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()

    mocks.updateBottle.mockResolvedValueOnce({ success: true, data: { ...bottles[2], status: 'removed', removal_note: 'Broken', updated_at: 'v-b3-10' } })
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(mocks.updateBottle).toHaveBeenCalledTimes(2)
    expect(mocks.updateBottle).toHaveBeenLastCalledWith('b3', expect.objectContaining({ status: 'removed', removal_note: 'Broken', opened_at: '2026-02-01' }), 'v-b3-9')
  })

  it('keeps a filtered row available through a refresh and confirms a lost Undo without offering another Undo', async () => {
    const user = userEvent.setup()
    const opened = { ...bottles[2], status: 'open' as const, opened_at: localDate(), updated_at: 'v-b3-2' }
    mocks.updateBottle.mockResolvedValueOnce({ success: true, data: opened })
    const { rerender } = render(<BarList bottles={bottles} />)
    await user.click(screen.getByRole('button', { name: 'Open: Campari' }))
    await user.click(screen.getByRole('button', { name: 'Open' }))
    mocks.updateBottle.mockResolvedValueOnce({ success: false, error: 'Interrupted' })
    mocks.getBottle.mockResolvedValueOnce({ success: false, error: 'Offline' })
    await user.click(screen.getByRole('button', { name: 'Undo' }))

    const restored = { ...bottles[2], updated_at: 'v-b3-3' }
    rerender(<BarList bottles={[bottles[0], restored]} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Mark low: Jameson' }).disabled).toBe(false)
    mocks.getBottle.mockResolvedValueOnce({ success: true, data: restored })
    await user.click(screen.getByRole('button', { name: 'Reload: Campari' }))
    expect(mocks.updateBottle).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Open: Campari' })).toBeTruthy()
  })

  it('offers a first bottle when My Bar is empty', () => {
    render(<BarList bottles={[]} />)
    expect(screen.getByText('My Bar is empty')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Add bottle' }).getAttribute('href')).toBe('/bar/new?returnTo=%2Fbar')
  })
})
