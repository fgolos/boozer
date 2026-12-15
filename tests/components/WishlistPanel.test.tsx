import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import WishlistPanel from '@/components/WishlistPanel'
import type { WishlistEntry } from '@/lib/types'

const mocks = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), remove: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => '/' }))
vi.mock('@/lib/actions/wishlist', () => ({
  createWishlistEntry: mocks.create,
  updateWishlistEntry: mocks.update,
  deleteWishlistEntry: mocks.remove,
}))

const entry: WishlistEntry = {
  id: 'one', user_id: 'owner', text: 'Original', notes: null,
  created_at: '2026-01-01', updated_at: '2026-01-01',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('keeps a successful edit while waiting for refreshed server props', async () => {
  mocks.update.mockResolvedValue({ success: true, data: { ...entry, text: 'Saved' } })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[entry]} />)
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  const input = screen.getByDisplayValue('Original')
  await user.clear(input)
  await user.type(input, 'Saved')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(screen.getByRole('link', { name: 'Saved' })).toBeTruthy())
})

it('retains the edit and its original version when server props refresh', async () => {
  mocks.update.mockResolvedValue({ success: false, error: 'Changed elsewhere' })
  const user = userEvent.setup()
  const { rerender } = render(<WishlistPanel entries={[{ ...entry, notes: 'Original notes' }]} />)
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  const notes = screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement
  await user.type(notes, '{End} draft')

  rerender(<WishlistPanel entries={[{ ...entry, text: 'Remote', notes: 'Remote notes', updated_at: 'new-version' }]} />)
  expect(notes.value).toBe('Original notes draft')
  expect(notes.closest('[data-unsaved-edit]')?.getAttribute('data-unsaved-edit')).toBe('true')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(mocks.update).toHaveBeenCalledWith(
    entry.id,
    { text: entry.text, notes: 'Original notes draft' },
    entry.updated_at,
  )
})

it('shows a failed add in an empty wishlist', async () => {
  mocks.create.mockResolvedValue({ success: false, error: 'Could not add item' })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[]} />)
  await user.type(screen.getByPlaceholderText('Wishlist item…'), 'New')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(await screen.findByText('Could not add item')).toBeTruthy()
  expect((screen.getByPlaceholderText('Wishlist item…') as HTMLInputElement).value).toBe('New')
})

it('preserves the add draft while a request is pending and after a failure', async () => {
  let finish!: (result: { success: false; error: string }) => void
  mocks.create.mockReturnValue(new Promise((resolve) => { finish = resolve }))
  const user = userEvent.setup()
  render(<WishlistPanel entries={[entry]} />)

  const title = screen.getByPlaceholderText('Wishlist item…') as HTMLInputElement
  const notes = screen.getByRole('textbox', { name: 'New wishlist item notes' }) as HTMLTextAreaElement
  await user.type(title, 'New')
  await user.type(notes, 'First{Enter}Second')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(title.disabled).toBe(true)
  expect(notes.disabled).toBe(true)
  expect(screen.getByRole('button', { name: 'Add' }).hasAttribute('disabled')).toBe(true)
  await act(async () => finish({ success: false, error: 'Could not add item' }))
  expect(await screen.findByText('Could not add item')).toBeTruthy()
  expect(title.disabled).toBe(false)
  expect(notes.value).toBe('First\nSecond')
})

it('protects an in-flight edit and retains it after a conflict', async () => {
  let finish!: (result: { success: false; error: string }) => void
  mocks.update.mockReturnValue(new Promise((resolve) => { finish = resolve }))
  const user = userEvent.setup()
  render(<WishlistPanel entries={[entry, { ...entry, id: 'two', text: 'Other' }]} />)

  await user.click(within(screen.getByRole('link', { name: 'Original' }).closest('li')!).getByRole('button', { name: 'Edit' }))
  const notes = screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement
  await user.type(notes, 'Unsaved{Enter}notes')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(notes.disabled).toBe(true)
  expect(screen.getByRole('button', { name: 'Cancel' }).hasAttribute('disabled')).toBe(true)
  expect(screen.getByRole('button', { name: 'Edit' }).hasAttribute('disabled')).toBe(true)
  await act(async () => finish({ success: false, error: 'Changed elsewhere' }))
  expect(await screen.findByText('Changed elsewhere')).toBeTruthy()
  expect(notes.disabled).toBe(false)
  expect(notes.value).toBe('Unsaved\nnotes')
  expect(mocks.update).toHaveBeenCalledWith(
    'one',
    { text: 'Original', notes: 'Unsaved\nnotes' },
    entry.updated_at,
  )
})

it('preserves multiline notes on add and submits with Ctrl+Enter', async () => {
  mocks.create.mockResolvedValue({
    success: true,
    data: { ...entry, id: 'created', text: 'New', notes: 'Line one\nLine two' },
  })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[]} />)

  await user.type(screen.getByPlaceholderText('Wishlist item…'), 'New')
  const notes = screen.getByRole('textbox', { name: 'New wishlist item notes' })
  await user.type(notes, 'Line one{Enter}Line two')
  await user.keyboard('{Control>}{Enter}{/Control}')

  await waitFor(() => expect(mocks.create).toHaveBeenCalledWith('New', 'Line one\nLine two'))
})

it('grows and shrinks single-line notes fields, capping their height', async () => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this instanceof HTMLTextAreaElement ? this.value.split('\n').length * 20 : 0
  })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[{ ...entry, notes: 'First\nSecond\nThird' }]} />)

  const addNotes = screen.getByRole('textbox', { name: 'New wishlist item notes' }) as HTMLTextAreaElement
  expect(addNotes.rows).toBe(1)
  expect(addNotes.style.height).toBe('20px')
  fireEvent.change(addNotes, { target: { value: 'One\nTwo\nThree' } })
  expect(addNotes.style.height).toBe('60px')
  fireEvent.change(addNotes, { target: { value: Array(15).fill('line').join('\n') } })
  expect(addNotes.style.height).toBe('240px')
  expect(addNotes.style.overflowY).toBe('auto')
  fireEvent.change(addNotes, { target: { value: '' } })
  expect(addNotes.style.height).toBe('20px')
  expect(addNotes.style.overflowY).toBe('hidden')

  await user.click(screen.getByRole('button', { name: 'Edit' }))
  const editNotes = screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement
  expect(editNotes.rows).toBe(1)
  expect(editNotes.style.height).toBe('60px')
})

it('preserves multiline notes on edit and cancels with Escape', async () => {
  const multiline = { ...entry, notes: 'First line\nSecond line' }
  mocks.update.mockResolvedValue({ success: true, data: multiline })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[multiline]} />)

  await user.click(screen.getByRole('button', { name: 'Edit' }))
  const notes = screen.getByRole('textbox', { name: 'Wishlist notes' })
  expect((notes as HTMLTextAreaElement).value).toBe('First line\nSecond line')
  await user.clear(notes)
  await user.type(notes, 'Revised{Enter}line')
  await user.keyboard('{Control>}{Enter}{/Control}')
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(
    'one',
    { text: 'Original', notes: 'Revised\nline' },
    '2026-01-01',
  ))

  await user.click(screen.getByRole('button', { name: 'Edit' }))
  await user.type(screen.getByRole('textbox', { name: 'Wishlist notes' }), 'draft')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('textbox', { name: 'Wishlist notes' })).toBeNull()
})

it('does not save or cancel notes while an IME composition is active', async () => {
  const user = userEvent.setup()
  render(<WishlistPanel entries={[entry]} />)
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  const notes = screen.getByRole('textbox', { name: 'Wishlist notes' })
  fireEvent.keyDown(notes, { key: 'Enter', ctrlKey: true, isComposing: true })
  fireEvent.keyDown(notes, { key: 'Escape', isComposing: true })
  expect(mocks.update).not.toHaveBeenCalled()
  expect(screen.getByRole('textbox', { name: 'Wishlist notes' })).toBeTruthy()
})

it('offers independent inline expansion only for notes exceeding one line', async () => {
  const short = { ...entry, id: 'short', text: 'Short', notes: 'One short line' }
  const long = {
    ...entry,
    id: 'long',
    text: 'Long',
    notes: 'Long guidance '.repeat(20) + 'https://example.com/very/long/path\nMore details https://example.org/alternative',
  }
  const second = { ...entry, id: 'second', text: 'Second', notes: 'Another\nnote' }
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.textContent?.includes('\n') ? 32 : 16
  })

  const user = userEvent.setup()
  render(<WishlistPanel entries={[short, long, second]} />)

  const buttons = screen.getAllByRole('button', { name: 'Show more of the notes' })
  expect(buttons).toHaveLength(2)
  const row = screen.getByRole('link', { name: 'Long' }).closest('li')!
  const showMore = within(row).getByRole('button', { name: 'Show more of the notes' })
  expect(showMore.textContent).toBe('More')
  expect(showMore.getAttribute('aria-expanded')).toBe('false')
  const firstLink = within(row).getByRole('link', { name: 'https://example.com/very/long/path' })
  expect(firstLink.getAttribute('href')).toBe('https://example.com/very/long/path')
  expect(firstLink.textContent).toBe('example.com')
  expect(within(row).queryByRole('link', { name: 'https://example.org/alternative' })).toBeNull()
  firstLink.focus()
  await user.tab()
  expect(document.activeElement).toBe(showMore)

  await user.click(showMore)
  const showLess = within(row).getByRole('button', { name: 'Show less of the notes' })
  expect(showLess.textContent).toBe('Less')
  expect(showLess).toBe(showMore)
  expect(document.activeElement).toBe(showLess)
  expect(showLess.getAttribute('aria-expanded')).toBe('true')
  expect(within(row).getByRole('link', { name: 'https://example.com/very/long/path' }).textContent).toBe('example.com')
  const secondLink = within(row).getByRole('link', { name: 'https://example.org/alternative' })
  expect(secondLink.getAttribute('href')).toBe('https://example.org/alternative')
  expect(secondLink.textContent).toBe('example.org')
  expect(screen.getAllByRole('button', { name: 'Show more of the notes' })).toHaveLength(1)

  await user.click(showLess)
  expect(within(row).getByRole('button', { name: 'Show more of the notes' }).getAttribute('aria-expanded')).toBe('false')
  expect(within(row).queryByRole('link', { name: 'https://example.org/alternative' })).toBeNull()
})

it('keeps the original address when a collapsed note begins with an HTTP link', () => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(32)
  render(<WishlistPanel entries={[{ ...entry, notes: 'http://example.com/path\nAdditional details' }]} />)

  const link = screen.getByRole('link', { name: 'http://example.com/path' })
  expect(link.textContent).toBe('example.com')
  expect(link.getAttribute('href')).toBe('http://example.com/path')
})

it('removes only the leading www from displayed hostnames while retaining the complete URL', async () => {
  const url = 'https://www.ikiPasimatymo.lt/produktai/monin?ref=one#details'
  const other = 'https://shop.example.com/path'
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(32)
  const user = userEvent.setup()
  render(<WishlistPanel entries={[{ ...entry, notes: `${url}\n${other}` }]} />)

  const link = screen.getByRole('link', { name: url })
  expect(link.textContent).toBe('ikiPasimatymo.lt')
  expect(link.getAttribute('href')).toBe(url)
  expect(link.getAttribute('title')).toBe(url)
  await user.click(screen.getByRole('button', { name: 'Show more of the notes' }))
  expect(screen.getByRole('link', { name: url }).textContent).toBe('ikiPasimatymo.lt')
  expect(screen.getByRole('link', { name: other }).textContent).toBe('shop.example.com')
})

it('separates collapsed text and links without changing expanded or editable notes', async () => {
  const notes = 'Before\nhttps://www.example.com/path\n\tAlternative option'
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(32)
  const user = userEvent.setup()
  render(<WishlistPanel entries={[{ ...entry, notes }]} />)

  const preview = document.getElementById('wishlist-note-one')!
  expect(preview.textContent).toBe('Before example.com Alternative option')
  expect(preview.querySelector('a')?.previousElementSibling?.getAttribute('style')).toContain('white-space: pre')
  expect(preview.querySelector('a')?.nextElementSibling?.getAttribute('style')).toContain('white-space: pre')
  await user.click(screen.getByRole('button', { name: 'Show more of the notes' }))
  expect(preview.textContent).toBe('Before\nexample.com\n\tAlternative option')
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  expect((screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement).value).toBe(notes)
})

it('normalizes collapsed multiline notes without links', async () => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(32)
  const user = userEvent.setup()
  render(<WishlistPanel entries={[{ ...entry, notes: 'First\n\tSecond' }]} />)
  const preview = document.getElementById('wishlist-note-one')!
  expect(preview.textContent).toBe('First Second')
  await user.click(screen.getByRole('button', { name: 'Show more of the notes' }))
  expect(preview.textContent).toBe('First\n\tSecond')
})

it('orders newly created and refreshed items newest-first with deterministic ties', async () => {
  const older = { ...entry, id: '00000000-0000-0000-0000-000000000001', text: 'Older', created_at: '2026-01-01T00:00:00.123400+00:00' }
  const tie = { ...entry, id: '00000000-0000-0000-0000-000000000002', text: 'Tie', created_at: '2026-01-01T00:00:00.123456+00:00' }
  const created = { ...tie, id: '00000000-0000-0000-0000-000000000003', text: 'New' }
  mocks.create.mockResolvedValue({ success: true, data: created })
  const user = userEvent.setup()
  const { rerender } = render(<WishlistPanel entries={[tie, older]} />)
  const names = () => within(screen.getByRole('list')).getAllByRole('link').map((link) => link.textContent)

  await user.type(screen.getByPlaceholderText('Wishlist item…'), 'New')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(names()).toEqual(['New', 'Tie', 'Older']))
  rerender(<WishlistPanel entries={[created, tie, older]} />)
  await waitFor(() => expect(names()).toEqual(['New', 'Tie', 'Older']))
})

it('keeps the ten newest entries after creation', async () => {
  const existing = Array.from({ length: 10 }, (_, index) => ({
    ...entry, id: String(index).padStart(2, '0'), text: `Item ${index}`,
  })).reverse()
  const created = { ...entry, id: 'new', text: 'Newest', created_at: '2026-01-02' }
  mocks.create.mockResolvedValue({ success: true, data: created })
  const user = userEvent.setup()
  render(<WishlistPanel entries={existing} />)

  await user.type(screen.getByPlaceholderText('Wishlist item…'), 'Newest')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(10))
  expect(screen.getByRole('link', { name: 'Newest' })).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Item 0' })).toBeNull()
})

it('reorders refreshed entries without discarding an active edit', async () => {
  const first = { ...entry, id: 'first', text: 'First', created_at: '2026-01-02' }
  const second = { ...entry, id: 'second', text: 'Second', created_at: '2026-01-01' }
  const newest = { ...entry, id: 'newest', text: 'Newest', created_at: '2026-01-03' }
  const user = userEvent.setup()
  const { rerender } = render(<WishlistPanel entries={[first, second]} />)
  await user.click(within(screen.getByRole('link', { name: 'First' }).closest('li')!).getByRole('button', { name: 'Edit' }))
  const notes = screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement
  await user.type(notes, 'Draft')
  rerender(<WishlistPanel entries={[newest, first, second]} />)
  const rows = within(screen.getByRole('list')).getAllByRole('listitem')
  expect(rows[0].textContent).toContain('Newest')
  expect(within(rows[1]).getByDisplayValue('First')).toBeTruthy()
  expect(notes.value).toBe('Draft')
})

it('retains an edit started while an add request is pending', async () => {
  const existing = Array.from({ length: 10 }, (_, index) => ({
    ...entry, id: String(index).padStart(2, '0'), text: `Item ${index}`,
  })).reverse()
  const created = { ...entry, id: 'new', text: 'Newest', created_at: '2026-01-02' }
  let finish!: (result: { success: true; data: WishlistEntry }) => void
  mocks.create.mockReturnValue(new Promise((resolve) => { finish = resolve }))
  const user = userEvent.setup()
  render(<WishlistPanel entries={existing} />)

  await user.type(screen.getByPlaceholderText('Wishlist item…'), 'Newest')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  await user.click(within(screen.getByRole('link', { name: 'Item 0' }).closest('li')!).getByRole('button', { name: 'Edit' }))
  await user.type(screen.getByRole('textbox', { name: 'Wishlist notes' }), 'Draft')
  await act(async () => finish({ success: true, data: created }))
  expect(screen.getByDisplayValue('Item 0')).toBeTruthy()
  expect((screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement).value).toBe('Draft')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(10)
  expect(screen.queryByRole('link', { name: 'Item 0' })).toBeNull()
})

it('measures compact URLs and preserves full addresses when editing', async () => {
  const notes = 'See https://example.com/a/very/long/path?option=yes'
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.textContent?.includes('/a/very/long/path') ? 32 : 16
  })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[{ ...entry, notes }]} />)

  const link = screen.getByRole('link', { name: 'https://example.com/a/very/long/path?option=yes' })
  expect(link.textContent).toBe('example.com')
  expect(link.getAttribute('href')).toBe('https://example.com/a/very/long/path?option=yes')
  expect(screen.queryByRole('button', { name: 'Show more of the notes' })).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Edit' }))
  expect((screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement).value).toBe(notes)
})

it('updates the expansion control when available width or notes change', async () => {
  let height = 16
  let onResize: ResizeObserverCallback = () => {}
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => height)
  vi.stubGlobal('ResizeObserver', class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
      if (target.getAttribute('aria-hidden') === 'true') onResize = this.callback
    }
    disconnect() {}
  })

  const { rerender } = render(<WishlistPanel entries={[{ ...entry, notes: 'Some notes' }]} />)
  expect(screen.queryByRole('button', { name: 'Show more of the notes' })).toBeNull()
  height = 32
  act(() => onResize([], {} as ResizeObserver))
  expect(screen.getByRole('button', { name: 'Show more of the notes' })).toBeTruthy()
  height = 16
  act(() => onResize([], {} as ResizeObserver))
  expect(screen.queryByRole('button', { name: 'Show more of the notes' })).toBeNull()
  height = 32
  rerender(<WishlistPanel entries={[{ ...entry, notes: 'Updated notes' }]} />)
  expect(await screen.findByRole('button', { name: 'Show more of the notes' })).toBeTruthy()
})
