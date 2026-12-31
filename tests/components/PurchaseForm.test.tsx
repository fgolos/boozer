import { describe, expect, it, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PurchaseForm from '@/app/purchases/_components/PurchaseForm'
import { ROUTES } from '@/lib/routes'
import type { Purchase } from '@/lib/types'

const purchase: Purchase = {
  id: 'p-1', user_id: 'u-1', store_id: 's-1', item_id: 'i-1',
  legacy_name: null, purchased_at: '2026-01-01', quantity: 1, unit_volume_ml: 700,
  unit_price_eur: '18.99', fx_currency: null, fx_unit_price: null, product_url: null,
  notes: null, photo_urls: null, created_at: '', updated_at: '',
}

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
    id,
    onNewName,
  }: {
    id: string
    onNewName: (name: string) => void
  }) {
    return (
      <input
        id={id}
        data-testid="store-input"
        onChange={(e) => onNewName(e.target.value)}
      />
    )
  },
}))

vi.mock('@/components/ItemTypeaheadInput', () => ({
  default: function MockItemTypeaheadInput({
    id,
    value,
    onChange,
  }: {
    id: string
    value: string
    onChange: (value: string) => void
  }) {
    return (
      <input
        id={id}
        data-testid="item-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  },
}))

vi.mock('@/components/CategoryTypeaheadInput', () => ({
  default: function MockCategoryTypeaheadInput({
    id,
    value,
    onChange,
  }: {
    id: string
    value: string
    onChange: (value: string) => void
  }) {
    return (
      <input
        id={id}
        data-testid="category-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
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

    expect((await screen.findByRole('alert')).textContent).toContain('Item is required.')
    expect(document.activeElement).toBe(screen.getByLabelText('Item *'))
    expect(mocks.createPurchase).not.toHaveBeenCalled()
  })

  it('tabs through volume and quantity before price and date', async () => {
    const user = userEvent.setup()
    render(<PurchaseForm mode="create" cancelHref="/purchases" />)
    await user.type(screen.getByLabelText('Item *'), 'Tonic')
    const controls = [
      screen.getByLabelText('Category *'),
      screen.getByPlaceholderText('mL'),
      ...screen.getAllByRole('button', { name: /^Quantity / }),
      screen.getByLabelText('Quantity *'),
      screen.getByLabelText('Price (€) *'),
      screen.getByLabelText('Date *'),
      screen.getByLabelText('Product URL (optional)'),
      screen.getByLabelText('Notes (optional)'),
    ]
    for (const control of controls) {
      await user.tab()
      expect(document.activeElement).toBe(control)
    }
  })

  it('focuses the first invalid purchase field in workflow order', async () => {
    const user = userEvent.setup()
    render(<PurchaseForm mode="create" cancelHref="/purchases" />)
    const save = screen.getByRole('button', { name: 'Save purchase' })
    const volume = screen.getByPlaceholderText('mL')
    const quantity = screen.getByLabelText('Quantity *')
    const price = screen.getByLabelText('Price (€) *')
    const date = screen.getByLabelText('Date *')
    await user.type(screen.getByLabelText('Store *'), 'Market')
    await user.type(screen.getByLabelText('Item *'), 'Tonic')
    await user.type(volume, '0')
    await user.type(quantity, '0')
    await user.clear(date)
    await user.click(save)
    expect(document.activeElement).toBe(screen.getByLabelText('Category *'))
    await user.keyboard('Mixer')
    await user.click(save)
    expect(document.activeElement).toBe(volume)
    await user.clear(volume)
    await user.click(save)
    expect(document.activeElement).toBe(quantity)
    await user.click(screen.getByRole('button', { name: 'Quantity 6' }))
    await user.click(save)
    expect(document.activeElement).toBe(price)
    await user.keyboard('2.50')
    await user.click(save)
    expect(document.activeElement).toBe(date)
    expect(mocks.createPurchase).not.toHaveBeenCalled()
  })

  it('reserves space for validation feedback even when the message wraps', async () => {
    let height = 46
    let onResize: (() => void) | undefined
    vi.stubGlobal('ResizeObserver', class {
      constructor(listener: () => void) { onResize = listener }
      observe() {}
      disconnect() {}
    })
    const originalRect = HTMLElement.prototype.getBoundingClientRect
    const measure = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.querySelector(':scope > [role="alert"]') ? new DOMRect(0, 0, 240, height) : originalRect.call(this)
    })
    try {
      const { container } = render(<PurchaseForm mode="create" cancelHref="/purchases" />)
      await userEvent.click(screen.getByRole('button', { name: 'Save purchase' }))
      expect(screen.getByRole('alert').textContent).toBe('Store is required.')
      const spacer = container.querySelector<HTMLElement>('form > [aria-hidden="true"]')
      expect(spacer?.style.height).toBe('46px')

      height = 66
      onResize?.()
      expect(spacer?.style.height).toBe('66px')
      expect(mocks.createPurchase).not.toHaveBeenCalled()
    } finally {
      measure.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('rejects zero and negative prices as out of range', async () => {
    const user = userEvent.setup()

    render(<PurchaseForm mode="create" cancelHref="/purchases" />)

    await user.type(screen.getByTestId('store-input'), 'My Store')
    await user.type(screen.getByTestId('item-input'), 'Jameson')
    await user.type(screen.getByTestId('category-input'), 'Whiskey')

    const priceInput = screen.getByLabelText('Price (€) *')

    await user.type(priceInput, '0')
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Price must be a valid number greater than 0.')
    expect(mocks.createPurchase).not.toHaveBeenCalled()

    await user.clear(priceInput)
    await user.type(priceInput, '-5')
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Price must be a valid number greater than 0.')
    expect(mocks.createPurchase).not.toHaveBeenCalled()
  })

  it('submits successfully for valid create input', async () => {
    const user = userEvent.setup()

    render(<PurchaseForm mode="create" cancelHref="/purchases" />)

    await user.type(screen.getByTestId('store-input'), 'My Store')
    await user.type(screen.getByTestId('item-input'), 'Jameson')
    await user.type(screen.getByTestId('category-input'), 'Whiskey')
    await user.type(screen.getByLabelText('Price (€) *'), '12.50')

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

  it('adds the purchased quantity to My Bar by default, fewer bottles or none, retrying with the same purchase ID', async () => {
    const user = userEvent.setup()
    mocks.createPurchase.mockResolvedValue({ success: false, error: 'Database failed' })
    render(<PurchaseForm mode="create" cancelHref="/purchases" />)
    await user.type(screen.getByTestId('store-input'), 'My Store')
    await user.type(screen.getByTestId('item-input'), 'Jameson')
    await user.type(screen.getByTestId('category-input'), 'Whiskey')
    await user.type(screen.getByLabelText('Price (€) *'), '12.50')
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Add to My Bar' }).checked).toBe(true)
    expect(screen.queryByLabelText('Sealed bottles')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Quantity 3' }))
    const count = screen.getByLabelText<HTMLInputElement>('Sealed bottles')
    expect(count.value).toBe('3')

    const save = () => user.click(screen.getByRole('button', { name: 'Save purchase' }))
    await save()
    expect(mocks.createPurchase).toHaveBeenLastCalledWith(expect.objectContaining({ quantity: 3, bar_quantity: 3 }))
    const id = mocks.createPurchase.mock.calls[0][0].id
    expect(id).toMatch(/^[0-9a-f-]{36}$/)

    await user.clear(count)
    await user.type(count, '2')
    await save()
    expect(mocks.createPurchase).toHaveBeenLastCalledWith(expect.objectContaining({ id, bar_quantity: 2 }))

    await user.clear(count)
    await user.type(count, '4')
    await save()
    expect(screen.getByRole('alert').textContent).toBe('My Bar bottles must be a whole number from 0 to 3.')
    expect(mocks.createPurchase).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('checkbox', { name: 'Add to My Bar' }))
    await save()
    expect(mocks.createPurchase).toHaveBeenLastCalledWith(expect.objectContaining({ id, bar_quantity: 0 }))
  })

  it('never adds stock while editing and warns that deleting keeps linked bottles', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    try {
      render(<PurchaseForm mode="edit" purchase={purchase} linkedBottles={2} cancelHref="/purchases" />)
      expect(screen.queryByRole('checkbox', { name: 'Add to My Bar' })).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
      expect(confirm).toHaveBeenCalledWith('Delete this purchase? Its 2 My Bar bottles will stay in My Bar without a purchase link.')
      expect(mocks.deletePurchase).not.toHaveBeenCalled()
    } finally {
      confirm.mockRestore()
    }
  })

  it('recognizes six on edit and switches between custom quantities and presets', async () => {
    const user = userEvent.setup()
    render(<PurchaseForm mode="edit" purchase={{ ...purchase, quantity: 6 }} cancelHref="/purchases" />)
    const custom = screen.getByLabelText<HTMLInputElement>('Quantity *')
    const selected = () => screen.getByRole('button', { name: /^Quantity /, pressed: true })
    expect(selected().textContent).toBe('6')
    expect(custom.value).toBe('')
    await user.type(custom, '12')
    await user.tab()
    expect(custom.value).toBe('12')
    await user.click(screen.getByRole('button', { name: 'Quantity 4' }))
    expect(custom.value).toBe('')
    expect(selected().textContent).toBe('4')
    await user.type(custom, '5')
    await user.tab()
    expect(selected().textContent).toBe('5')
    expect(custom.value).toBe('')
  })

  it('keeps More details closed without saved FX or legacy data and opens it for any populated field', () => {
    const { rerender } = render(<PurchaseForm key="empty" mode="edit" purchase={purchase} cancelHref="/purchases" />)
    expect(screen.getByText('More details').closest('details')?.open).toBe(false)
    for (const [index, fields] of [{ fx_currency: 'USD' }, { fx_unit_price: '0' }, { legacy_name: 'Older name' }].entries()) {
      rerender(<PurchaseForm key={index} mode="edit" purchase={{ ...purchase, ...fields }} cancelHref="/purchases" />)
      expect(screen.getByText('More details').closest('details')?.open).toBe(true)
    }
  })

  const item = { id: 'canonical', name: 'Campari Bitter', category: 'Aperitif' }
  const wish = { id: 'w-1', name: 'campari bitter', matches: [item], productUrl: null, priceHint: null }

  it('saves a unique Wishlist match by ID without proposing another item', async () => {
    const user = userEvent.setup()
    render(<PurchaseForm mode="create" cancelHref="/" wishlist={wish} />)
    expect(screen.getByDisplayValue(item.name)).toBeTruthy()
    expect(screen.queryByTestId('category-input')).toBeNull()
    expect(screen.queryByText(/Previous Wishlist price/)).toBeNull()
    await user.type(screen.getByTestId('store-input'), 'My Store')
    await user.type(screen.getByLabelText('Price (€) *'), '18')
    await user.click(screen.getByLabelText('Remove from wishlist'))
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))
    expect(mocks.createPurchase).toHaveBeenCalledWith(expect.objectContaining({ item_id: item.id }))
    expect(mocks.createPurchase.mock.calls[0][0]).not.toHaveProperty('new_item_name')
  })

  it('requires an explicit choice between matching Wishlist items', async () => {
    const user = userEvent.setup()
    const other = { ...item, id: 'second', category: 'Bitters' }
    render(<PurchaseForm mode="create" cancelHref="/" wishlist={{ ...wish, matches: [item, other] }} />)
    expect(screen.queryByTestId('category-input')).toBeNull()
    await user.type(screen.getByTestId('store-input'), 'My Store')
    await user.type(screen.getByLabelText('Price (€) *'), '18')
    await user.click(screen.getByLabelText('Remove from wishlist'))
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))
    expect(mocks.createPurchase).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Campari Bitter · Aperitif/ }))
    await user.click(screen.getByRole('button', { name: /Campari Bitter · Bitters/ }))
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))
    expect(mocks.createPurchase).toHaveBeenCalledWith(expect.objectContaining({ item_id: other.id }))
  })

  it('shows a prior Wishlist price as a hint without filling the purchase price', () => {
    const productUrl = 'https://example.com/products/rum'
    render(<PurchaseForm mode="create" cancelHref="/" wishlist={{ ...wish, productUrl, priceHint: '33,99 €' }} />)
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Product URL (optional)' }).value).toBe(productUrl)
    const price = screen.getByRole<HTMLInputElement>('textbox', { name: 'Price (€) *' })
    expect(price.value).toBe('')
    const hint = screen.getByText(/Previous Wishlist price:/)
    expect(hint.textContent).toContain('33,99 €')
    expect(price.getAttribute('aria-describedby')).toBe(hint.id)
  })

  it('does not offer to save again when the purchase succeeds but Wishlist removal fails', async () => {
    const user = userEvent.setup()
    mocks.deleteWishlistEntry.mockResolvedValueOnce({ success: false, error: 'Removal denied' })
    render(<PurchaseForm mode="create" cancelHref="/" wishlist={{ ...wish, name: 'Appleton Estate', matches: [] }} />)
    await user.type(screen.getByTestId('store-input'), 'My Store')
    expect(screen.getByDisplayValue('Appleton Estate')).toBeTruthy()
    await user.type(screen.getByTestId('category-input'), 'Rum')
    await user.type(screen.getByLabelText('Price (€) *'), '31.50')
    await user.click(screen.getByRole('button', { name: 'Save purchase' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Purchase saved')
    expect(mocks.createPurchase).toHaveBeenCalledOnce()
    expect(mocks.createPurchase).toHaveBeenCalledWith(expect.objectContaining({ unit_price_eur: 31.5, new_item_name: 'Appleton Estate' }))
    expect(mocks.deleteWishlistEntry).toHaveBeenCalledWith('w-1')
    expect(screen.queryByRole('button', { name: 'Save purchase' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Back to Home' }).getAttribute('href')).toBe('/')
  })

  it('reports a delete failure without navigating away', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    mocks.deletePurchase.mockResolvedValueOnce({ success: false, error: 'Purchase could not be deleted' })
    try {
      render(<PurchaseForm mode="edit" purchase={purchase} cancelHref="/purchases" />)
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
      expect((await screen.findByRole('alert')).textContent).toBe('Purchase could not be deleted')
      expect(mocks.deletePurchase).toHaveBeenCalledWith(purchase.id)
      expect(mocks.push).not.toHaveBeenCalled()
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Delete' }).disabled).toBe(false)
    } finally {
      confirm.mockRestore()
    }
  })
})
