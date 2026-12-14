import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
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

beforeEach(() => vi.resetAllMocks())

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

it('shows a failed add in an empty wishlist', async () => {
  mocks.create.mockResolvedValue({ success: false, error: 'Could not add item' })
  const user = userEvent.setup()
  render(<WishlistPanel entries={[]} />)
  await user.type(screen.getByPlaceholderText('Wishlist item…'), 'New')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  expect(await screen.findByText('Could not add item')).toBeTruthy()
})
