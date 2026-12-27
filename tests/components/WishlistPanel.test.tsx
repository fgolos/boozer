import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import WishlistPanel, { forgetExpandedWishes } from '@/components/WishlistPanel'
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
  forgetExpandedWishes()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

type User = ReturnType<typeof userEvent.setup>

function button(name: string) {
  return screen.getByRole('button', { name })
}

function expectOrder(titles: string[]) {
  const rows = screen.getAllByRole('listitem')
  expect(rows).toHaveLength(titles.length)
  titles.forEach((name, index) => expect(within(rows[index]).getByRole('button', { name })).toBeTruthy())
}

async function edit(user: User, name = entry.text) {
  const row = button(name)
  if (row.getAttribute('aria-expanded') === 'false') await user.click(row)
  await user.click(button(`Edit ${name}`))
}

async function openAdd(user: User) {
  await user.click(button('Add wishlist item'))
  return screen.getByRole<HTMLInputElement>('textbox', { name: 'New wishlist item' })
}

it('keeps a successful edit while waiting for refreshed server props', async () => {
  mocks.update.mockResolvedValue({ success: true, data: [{ ...entry, text: 'Saved' }] })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[entry]} />)
  await edit(user)
  const input = screen.getByDisplayValue('Original')
  await user.clear(input)
  await user.type(input, 'Saved')
  await user.click(button('Save'))
  expect(await screen.findByRole('button', { name: 'Saved' })).toBeTruthy()
})

it('retains the edit and its original version when server props refresh', async () => {
  mocks.update.mockResolvedValue({ success: false, error: 'Changed elsewhere' })
  const user = userEvent.setup()
  const { rerender } = render(<WishlistPanel entries={[{ ...entry, notes: 'Original notes' }]} />)
  await edit(user)
  const notes = screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement
  await user.type(notes, '{End} draft')

  rerender(<WishlistPanel entries={[{ ...entry, text: 'Remote', notes: 'Remote notes', updated_at: 'new-version' }]} />)
  expect(notes.value).toBe('Original notes draft')
  expect(notes.closest('[data-unsaved-edit]')?.getAttribute('data-unsaved-edit')).toBe('true')
  await user.click(button('Save'))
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
  await user.type(await openAdd(user), 'New')
  await user.click(button('Add'))
  expect(await screen.findByText('Could not add item')).toBeTruthy()
  expect((screen.getByPlaceholderText('Wishlist item…') as HTMLInputElement).value).toBe('New')
})

it('clears a saved add and reports when its server order cannot be refreshed', async () => {
  mocks.create.mockResolvedValue({ success: false, saved: true, error: 'Item was added, but refresh failed. Reload the page.' })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[]} />)
  await user.type(await openAdd(user), 'New')
  await user.click(button('Add'))
  expect(await screen.findByText('Item was added, but refresh failed. Reload the page.')).toBeTruthy()
  expect(screen.queryByRole('textbox')).toBeNull()
  expect((await openAdd(user)).value).toBe('')
})

it('preserves the add draft while a request is pending and after a failure', async () => {
  let finish!: (result: { success: false; error: string }) => void
  mocks.create.mockReturnValue(new Promise((resolve) => { finish = resolve }))
  const user = userEvent.setup()
  render(<WishlistPanel entries={[entry]} />)

  const title = await openAdd(user)
  await user.click(button('+ Add notes'))
  const notes = screen.getByRole('textbox', { name: 'New wishlist item notes' }) as HTMLTextAreaElement
  await user.type(title, 'New')
  await user.type(notes, 'First{Enter}Second')
  await user.click(button('Add'))
  expect(title.disabled).toBe(true)
  expect(notes.disabled).toBe(true)
  expect(button('Saving…').hasAttribute('disabled')).toBe(true)
  expect(button('Cancel adding wishlist item').hasAttribute('disabled')).toBe(true)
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

  await user.click(button('Other'))
  await edit(user)
  const notes = screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement
  await user.type(notes, 'Unsaved{Enter}notes')
  await user.click(button('Save'))
  expect(notes.disabled).toBe(true)
  expect(button('Cancel').hasAttribute('disabled')).toBe(true)
  expect(button('Edit Other').hasAttribute('disabled')).toBe(true)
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
    data: [{ ...entry, id: 'created', text: 'New', notes: 'Line one\nLine two' }],
  })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[]} />)

  await user.type(await openAdd(user), 'New')
  await user.click(button('+ Add notes'))
  const notes = screen.getByRole('textbox', { name: 'New wishlist item notes' })
  expect(document.activeElement).toBe(notes)
  await user.type(notes, 'Line one{Enter}Line two')
  await user.keyboard('{Control>}{Enter}{/Control}')

  await waitFor(() => expect(mocks.create).toHaveBeenCalledWith('New', 'Line one\nLine two'))
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(screen.getByText('Line one')).toBeTruthy()
  expect(screen.queryByText('Line two')).toBeNull()
})

it('grows and shrinks single-line notes fields, capping their height', async () => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this instanceof HTMLTextAreaElement ? this.value.split('\n').length * 20 : 0
  })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[{ ...entry, notes: 'First\nSecond\nThird' }]} />)

  await openAdd(user)
  await user.click(button('+ Add notes'))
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

  await edit(user)
  const editNotes = screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement
  expect(editNotes.rows).toBe(1)
  expect(editNotes.style.height).toBe('60px')
})

it('preserves multiline notes on edit and cancels with Escape', async () => {
  const multiline = { ...entry, notes: 'First line\nSecond line' }
  mocks.update.mockResolvedValue({ success: true, data: [multiline] })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[multiline]} />)

  await edit(user)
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

  await edit(user)
  await user.type(screen.getByRole('textbox', { name: 'Wishlist notes' }), 'draft')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('textbox', { name: 'Wishlist notes' })).toBeNull()
  expect(document.activeElement).toBe(button('Original'))
})

it('does not save or cancel notes while an IME composition is active', async () => {
  const user = userEvent.setup()
  render(<WishlistPanel entries={[entry]} />)
  await edit(user)
  const notes = screen.getByRole('textbox', { name: 'Wishlist notes' })
  fireEvent.keyDown(notes, { key: 'Enter', ctrlKey: true, isComposing: true })
  fireEvent.keyDown(notes, { key: 'Escape', isComposing: true })
  expect(mocks.update).not.toHaveBeenCalled()
  expect(screen.getByRole('textbox', { name: 'Wishlist notes' })).toBeTruthy()
})

it('keeps store links separate from the disclosure and expands multiple rows independently', async () => {
  const url = 'https://www.example.com/product?size=700'
  const other = 'https://example.org/alternative'
  const notes = `48,99 € · 0,7 л · 43% · ${url}\r\nТолько онлайн.\r\n51,25 € · ${other}`
  const user = userEvent.setup()
  render(<WishlistPanel entries={[{ ...entry, notes }, { ...entry, id: 'two', text: 'Second' }]} />)

  const first = button('Original')
  const link = screen.getByRole('link', { name: url })
  expect(link.closest('button')).toBeNull()
  expect(link.getAttribute('href')).toBe(url)
  expect(link.textContent).toBe('example.com')
  expect(screen.getByText(/^48,99 € · 0,7 л/).closest('strong')).toBeNull()
  expect(screen.queryByText('Только онлайн.')).toBeNull()
  expect(screen.queryByRole('link', { name: other })).toBeNull()
  expect(screen.queryByRole('button', { name: /^Edit |^Delete / })).toBeNull()
  expect(screen.queryByRole('link', { name: /Record purchase/ })).toBeNull()

  link.addEventListener('click', (event) => event.preventDefault())
  await user.click(link)
  expect(first.getAttribute('aria-expanded')).toBe('false')
  first.focus()
  await user.keyboard('{Enter}')
  expect(document.activeElement).toBe(first)
  expect(first.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getAllByRole('link', { name: url })).toHaveLength(1)
  expect(screen.getByText('Только онлайн.')).toBeTruthy()
  expect(screen.getByText(/^51,25 € ·/)).toBeTruthy()
  expect(screen.getByRole('link', { name: other }).getAttribute('href')).toBe(other)

  await user.click(button('Second'))
  expect(screen.getAllByRole('link', { name: /Record purchase/ })).toHaveLength(2)
  await user.click(first)
  expect(screen.queryByRole('link', { name: other })).toBeNull()
  expect(button('Second').getAttribute('aria-expanded')).toBe('true')
  expect(button('Edit Second')).toBeTruthy()
  expect(button('Delete Second')).toBeTruthy()
})

it('collapses the list without losing an open entry or an unsaved add draft', async () => {
  const user = userEvent.setup()
  render(<WishlistPanel entries={[entry]} />)
  const header = button('Wishlist 1')
  expect(screen.queryByRole('textbox')).toBeNull()
  await user.click(button('Original'))
  await user.click(header)
  expect(screen.queryByRole('list')).toBeNull()
  const title = await openAdd(user)
  expect(document.activeElement).toBe(title)
  expect(screen.queryByRole('textbox', { name: 'New wishlist item notes' })).toBeNull()
  await user.type(title, 'Draft')
  await user.click(header)
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(title.closest('[data-unsaved-edit="true"]')).toBeTruthy()
  await user.click(header)
  expect(screen.getByDisplayValue('Draft')).toBe(title)
  expect(button('Original').getAttribute('aria-expanded')).toBe('true')
  await user.click(button('Cancel adding wishlist item'))
  expect((await openAdd(user)).value).toBe('')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('textbox')).toBeNull()
  expect(document.activeElement).toBe(button('Add wishlist item'))
  expect(mocks.create).not.toHaveBeenCalled()
})

it('keeps the original address when a collapsed note begins with an HTTP link', () => {
  render(<WishlistPanel entries={[{ ...entry, notes: 'http://example.com/path\nAdditional details' }]} />)

  const link = screen.getByRole('link', { name: 'http://example.com/path' })
  expect(link.textContent).toBe('example.com')
  expect(link.getAttribute('href')).toBe('http://example.com/path')
})

it('removes only the leading www from displayed hostnames while retaining the complete URL', async () => {
  const url = 'https://www.ikiPasimatymo.lt/produktai/monin?ref=one#details'
  const other = 'https://shop.example.com/path'
  const user = userEvent.setup()
  render(<WishlistPanel entries={[{ ...entry, notes: `${url}\n${other}` }]} />)

  const link = screen.getByRole('link', { name: url })
  expect(link.textContent).toBe('ikiPasimatymo.lt')
  expect(link.getAttribute('href')).toBe(url)
  expect(link.getAttribute('title')).toBe(url)
  await user.click(button('Original'))
  expect(screen.getByRole('link', { name: url }).textContent).toBe('ikiPasimatymo.lt')
  expect(screen.getByRole('link', { name: other }).textContent).toBe('shop.example.com')
})

it('does not pull a link up from a later line or change handwritten notes in the editor', async () => {
  const notes = 'Before\nhttps://www.example.com/path\n\tAlternative option'
  const user = userEvent.setup()
  render(<WishlistPanel entries={[{ ...entry, notes }]} />)

  expect(screen.getByText('Before')).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
  await user.click(button('Original'))
  expect(screen.getByRole('link', { name: 'https://www.example.com/path' })).toBeTruthy()
  expect(screen.getByText('Alternative option').textContent).toBe('\tAlternative option')
  await edit(user)
  expect((screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement).value).toBe(notes)
})

it('shows additional links on a handwritten first line only after expansion', async () => {
  const user = userEvent.setup()
  const notes = 'See https://one.example/item or https://two.example/item'
  render(<WishlistPanel entries={[{ ...entry, notes }]} />)
  expect(screen.getAllByRole('link')).toHaveLength(1)
  await user.click(button('Original'))
  expect(screen.getByRole('link', { name: 'https://two.example/item' }).textContent).toBe('two.example')
})

it('uses the server order immediately after creation and after refresh', async () => {
  const first = { ...entry, id: 'first', text: 'apple' }
  const last = { ...entry, id: 'last', text: 'Zebra' }
  const created = { ...entry, id: 'created', text: 'Banana' }
  mocks.create.mockResolvedValue({ success: true, data: [first, created, last] })
  const user = userEvent.setup()
  const { rerender } = render(<WishlistPanel entries={[first, last]} />)

  await user.type(await openAdd(user), 'Banana{Enter}')
  expect(mocks.create).toHaveBeenCalledWith('Banana', null)
  await waitFor(() => expectOrder(['apple', 'Banana', 'Zebra']))
  rerender(<WishlistPanel entries={[first, created, last]} />)
  await waitFor(() => expectOrder(['apple', 'Banana', 'Zebra']))
})

it('shows all twelve entries with working notes, editing and purchase links', async () => {
  const notes = 'https://www.example.com/path\nNext line'
  const entries = Array.from({ length: 12 }, (_, index) => ({
    ...entry,
    id: String(index).padStart(2, '0'),
    text: `Item ${String(index).padStart(2, '0')}`,
    notes: index === 11 ? notes : null,
  }))
  const user = userEvent.setup()
  render(<WishlistPanel entries={entries} />)

  const rows = within(screen.getByRole('list')).getAllByRole('listitem')
  expectOrder(entries.map((item) => item.text))
  expect(screen.getByText('12')).toBeTruthy()
  const row = rows[11]
  await user.click(button('Item 11'))
  const purchaseUrl = new URL(within(row).getByRole('link', { name: 'Record purchase of Item 11' }).getAttribute('href')!, 'https://example.test')
  expect(purchaseUrl.pathname).toBe('/purchases/new')
  expect(purchaseUrl.searchParams.get('name')).toBe('Item 11')
  expect(purchaseUrl.searchParams.get('from_wishlist')).toBe('11')
  expect(purchaseUrl.searchParams.get('returnTo')).toBe('/')
  expect(within(row).getByRole('link', { name: 'https://www.example.com/path' }).textContent).toBe('example.com')
  expect(within(row).getByText('Next line')).toBeTruthy()
  await edit(user, 'Item 11')
  expect((within(row).getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement).value).toBe(notes)
})

it('keeps every entry in alphabetical order after creation', async () => {
  const existing = Array.from({ length: 10 }, (_, index) => ({
    ...entry, id: String(index).padStart(2, '0'), text: `Item ${index}`,
  }))
  const created = { ...entry, id: 'new', text: 'A new item' }
  mocks.create.mockResolvedValue({ success: true, data: [created, ...existing] })
  const user = userEvent.setup()
  render(<WishlistPanel entries={existing} />)

  await user.type(await openAdd(user), 'A new item')
  await user.click(button('Add'))
  expect(await screen.findByRole('button', { name: 'A new item' })).toBeTruthy()
  expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(11)
  expect(button('Item 9')).toBeTruthy()
})

it('moves a renamed item immediately without hiding entries', async () => {
  const existing = Array.from({ length: 11 }, (_, index) => ({
    ...entry, id: String(index).padStart(2, '0'), text: `Item ${String(index).padStart(2, '0')}`,
  }))
  const renamed = { ...existing[0], text: 'Zebra' }
  const sorted = [...existing.slice(1), renamed]
  mocks.update.mockResolvedValue({ success: true, data: sorted })
  const user = userEvent.setup()
  const { rerender } = render(<WishlistPanel entries={existing} />)
  await edit(user, 'Item 00')
  const title = screen.getByDisplayValue('Item 00')
  await user.clear(title)
  await user.type(title, 'Zebra')
  await user.click(button('Save'))
  expect(await screen.findByRole('button', { name: 'Zebra' })).toBeTruthy()
  expectOrder(sorted.map((item) => item.text))
  rerender(<WishlistPanel entries={sorted} />)
  expect(button('Zebra')).toBeTruthy()
})

it('moves a renamed item to its new visible position immediately', async () => {
  const apple = { ...entry, id: 'a', text: 'Apple' }
  const banana = { ...entry, id: 'b', text: 'Banana' }
  const renamed = { ...banana, text: 'Apricot' }
  mocks.update.mockResolvedValue({ success: true, data: [apple, renamed] })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[banana, apple]} />)
  await edit(user, 'Banana')
  const title = screen.getByDisplayValue('Banana')
  await user.clear(title)
  await user.type(title, 'Apricot')
  await user.click(button('Save'))
  await waitFor(() => expectOrder(['Apple', 'Apricot']))
})

it('retains the remaining entries after deleting an item', async () => {
  const existing = Array.from({ length: 11 }, (_, index) => ({
    ...entry, id: String(index).padStart(2, '0'), text: `Item ${String(index).padStart(2, '0')}`,
  }))
  mocks.remove.mockResolvedValue({ success: true })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
  const user = userEvent.setup()
  render(<WishlistPanel entries={existing} />)
  await user.click(button('Item 00'))
  await user.click(button('Delete Item 00'))
  expect(confirm).toHaveBeenCalledWith('Delete wishlist item "Item 00"?')
  expect(mocks.remove).not.toHaveBeenCalled()
  await user.click(button('Delete Item 00'))
  expect(mocks.remove).toHaveBeenCalledWith('00')
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Item 00' })).toBeNull())
  expect(button('Item 10')).toBeTruthy()
  expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(10)
})

it('reorders refreshed entries without discarding an active edit', async () => {
  const first = { ...entry, id: 'first', text: 'First' }
  const second = { ...entry, id: 'second', text: 'Second' }
  const newest = { ...entry, id: 'newest', text: 'Ahead' }
  const user = userEvent.setup()
  const { rerender } = render(<WishlistPanel entries={[first, second]} />)
  await edit(user, 'First')
  const notes = screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement
  await user.type(notes, 'Draft')
  rerender(<WishlistPanel entries={[newest, first, second]} />)
  const rows = within(screen.getByRole('list')).getAllByRole('listitem')
  expect(rows[0].textContent).toContain('Ahead')
  expect(within(rows[1]).getByDisplayValue('First')).toBeTruthy()
  expect(notes.value).toBe('Draft')
})

it('retains an edit started while an add request is pending', async () => {
  const existing = Array.from({ length: 10 }, (_, index) => ({
    ...entry, id: String(index).padStart(2, '0'), text: `Item ${index}`,
  }))
  const created = { ...entry, id: 'new', text: 'A new item' }
  let finish!: (result: { success: true; data: WishlistEntry[] }) => void
  mocks.create.mockReturnValue(new Promise((resolve) => { finish = resolve }))
  const user = userEvent.setup()
  render(<WishlistPanel entries={existing} />)

  await user.type(await openAdd(user), 'A new item')
  await user.click(button('Add'))
  await edit(user, 'Item 9')
  await user.type(screen.getByRole('textbox', { name: 'Wishlist notes' }), 'Draft')
  await act(async () => finish({ success: true, data: [created, ...existing] }))
  expect(screen.getByDisplayValue('Item 9')).toBeTruthy()
  expect((screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement).value).toBe('Draft')
  await user.click(button('Cancel'))
  expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(11)
  expect(button('Item 9')).toBeTruthy()
})

it('retains a draft removed remotely until cancellation and then shows the current list', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<WishlistPanel entries={[entry]} />)
  await edit(user)
  await user.type(screen.getByRole('textbox', { name: 'Wishlist notes' }), 'Draft')
  rerender(<WishlistPanel entries={[]} />)
  expect(screen.getByDisplayValue('Draft')).toBeTruthy()
  await user.click(button('Cancel'))
  expect(screen.queryByRole('listitem')).toBeNull()
})
