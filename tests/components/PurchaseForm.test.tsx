import { describe, expect, it, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PurchaseForm from '@/app/purchases/_components/PurchaseForm'
import { ROUTES } from '@/lib/routes'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  createPurchase: vi.fn(),
  updatePurchase: vi.fn(),
  deletePurchase: vi.fn(),
  getItemVolumeHistory: vi.fn(),
  deleteWishlistEntry: vi.fn(),
  setNearbyStore: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/neon/client', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: null }),
        }),
        not: () => ({
          not: () => Promise.resolve({ data: [] }),
        }),
      }),
    }),
  }),
}))

vi.mock('@/lib/actions/purchases', () => ({
  createPurchase: mocks.createPurchase,
  updatePurchase: mocks.updatePurchase,
  deletePurchase: mocks.deletePurchase,
}))

vi.mock('@/lib/actions/items', () => ({
  getItemVolumeHistory: mocks.getItemVolumeHistory,
}))

vi.mock('@/lib/actions/wishlist', () => ({
  deleteWishlistEntry: mocks.deleteWishlistEntry,
}))

vi.mock('@/lib/context/GeoContext', () => ({
  useGeo: () => ({
    nearbyStore: null,
    setNearbyStore: mocks.setNearbyStore,
  }),
}))

vi.mock('@/components/StoreTypeaheadInput', () => ({
  default: function MockStoreTypeaheadInput({
    onNewName,
  }: {
    onNewName: (name: string) => void
  }) {
    return (
      <input
        data-testid="store-input"
        onChange={(e) => onNewName(e.target.value)}
      />
    )
  },
}))

vi.mock('@/components/ItemTypeaheadInput', () => ({
  default: function MockItemTypeaheadInput({
    value,
    onChange,
  }: {
    value: string
    onChange: (value: string) => void
  }) {
    return (
      <input
        data-testid="item-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  },
}))

vi.mock('@/components/CategoryTypeaheadInput', () => ({
  default: function MockCategoryTypeaheadInput({
    value,
    onChange,
  }: {
    value: string
    onChange: (value: string) => void
  }) {
    return (
      <input
        data-testid="category-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  },
}))

vi.mock('@/components/ErrorAlert', () => ({
  default: function MockErrorAlert({ message }: { message: string }) {
    return <div data-testid="error-alert">{message}</div>
  },
}))

describe('PurchaseForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getItemVolumeHistory.mockResolvedValue({ success: true, data: { previousVolumes: [] } })
    mocks.createPurchase.mockResolvedValue({ success: true, data: { id: 'p-1' } })
  })

  it('shows the purchase URL and inline map link without fixed padding', async () => {
    const user = userEvent.setup()
    render(<PurchaseForm mode="create" cancelHref="/purchases" />)
    const url = screen.getByPlaceholderText('https://example.com')
    await user.type(url, 'https://www.example.com/long/product')
    const link = screen.getByRole('link', { name: 'example.com' })
    expect(link.parentElement).toBe(url.parentElement)
    expect(link.getAttribute('href')).toBe('https://www.example.com/long/product')
    expect(url.classList.contains('truncate')).toBe(true)
    await user.type(screen.getByTestId('store-input'), 'My Store')
    const coordinates = screen.getByPlaceholderText('e.g. 48.8566,2.3522')
    await user.type(coordinates, '54.7,25.3')
    const map = screen.getByRole('link', { name: 'Map' })
    expect(map.parentElement).toBe(coordinates.parentElement)
    expect(map.getAttribute('href')).toBe('https://www.google.com/maps?q=54.7,25.3')
  })

  it('places the provided Cancel destination beside the save action', () => {
    render(<PurchaseForm mode="create" cancelHref="/?q=wine" />)
    const cancel = screen.getByRole('link', { name: 'Cancel' })
    expect(cancel.getAttribute('href')).toBe('/?q=wine')
    expect(screen.getByRole('button', { name: 'Save purchase' }).parentElement).toBe(cancel.parentElement)
  })

  it('requires an item value before submit', async () => {
    const user = userEvent.setup()

    render(<PurchaseForm mode="create" cancelHref="/purchases" />)

    await user.type(screen.getByTestId('store-input'), 'My Store')
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))

    expect((await screen.findByTestId('error-alert')).textContent).toContain('Item is required.')
    expect(mocks.createPurchase).not.toHaveBeenCalled()
  })

  it('rejects zero and negative prices as out of range', async () => {
    const user = userEvent.setup()

    render(<PurchaseForm mode="create" cancelHref="/purchases" />)

    await user.type(screen.getByTestId('store-input'), 'My Store')
    await user.type(screen.getByTestId('item-input'), 'Jameson')
    await user.type(screen.getByTestId('category-input'), 'Whiskey')

    const priceInput = screen.getAllByPlaceholderText('0.00')[0]

    await user.type(priceInput, '0')
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))
    expect((await screen.findByTestId('error-alert')).textContent).toContain('Price must be a valid number greater than 0.')
    expect(mocks.createPurchase).not.toHaveBeenCalled()

    await user.clear(priceInput)
    await user.type(priceInput, '-5')
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))
    expect((await screen.findByTestId('error-alert')).textContent).toContain('Price must be a valid number greater than 0.')
    expect(mocks.createPurchase).not.toHaveBeenCalled()
  })

  it('submits successfully for valid create input', async () => {
    const user = userEvent.setup()

    render(<PurchaseForm mode="create" cancelHref="/purchases" />)

    await user.type(screen.getByTestId('store-input'), 'My Store')
    await user.type(screen.getByTestId('item-input'), 'Jameson')
    await user.type(screen.getByTestId('category-input'), 'Whiskey')
    await user.type(screen.getAllByPlaceholderText('0.00')[0], '12.50')

    await user.click(screen.getByRole('button', { name: 'Save purchase' }))

    await waitFor(() => {
      expect(mocks.createPurchase).toHaveBeenCalledWith(
        expect.objectContaining({
          new_store_name: 'My Store',
          new_item_name: 'Jameson',
          new_item_category: 'Whiskey',
          unit_price_eur: 12.5,
          quantity: 1,
        })
      )
    })

    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith(ROUTES.purchases)
    })
  })
})
