import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PurchaseSearchList from '@/components/PurchaseSearchList'
import type { Purchase, PurchasePplInput } from '@/lib/types'

const mocks = vi.hoisted(() => ({
  loadRanges: vi.fn<(column: string, ids: string[]) => Promise<{ data: PurchasePplInput[] }>>(),
  replace: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/lib/neon/client', () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({ in: mocks.loadRanges }),
    }),
  }),
}))

vi.mock('@/components/PurchaseCard', () => ({
  default: ({ purchase, pplColor }: { purchase: Purchase; pplColor?: string }) => (
    <div data-testid="purchase-card" data-color={pplColor}>{purchase.id}</div>
  ),
}))

vi.mock('@/components/PurchaseTable', () => ({
  default: () => <div data-testid="purchase-table" />,
}))

const purchase: Purchase = {
  id: 'purchase-1',
  user_id: 'user-1',
  store_id: 'store-1',
  item_id: 'item-1',
  legacy_name: null,
  purchased_at: '2026-01-01',
  quantity: 1,
  unit_volume_ml: 1000,
  unit_price_eur: '10.00',
  fx_currency: null,
  fx_unit_price: null,
  product_url: null,
  notes: null,
  photo_urls: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const props = {
  canSearch: true,
  placeholder: 'Search purchases',
  baseHref: '/purchases',
  buildSearchHref: (query: string) => `/purchases?q=${encodeURIComponent(query)}`,
  runSearch: async () => [],
  sectionTitle: 'Purchases',
}

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  mocks.loadRanges.mockReset()
  mocks.loadRanges.mockResolvedValue({ data: [purchase] })
})

describe('PurchaseSearchList price ranges', () => {
  it('restores the chosen view after another list uses a different one', async () => {
    const user = userEvent.setup()
    const data = { ...props, initialPurchases: [purchase] }
    const list = render(<PurchaseSearchList {...data} />)
    await user.click(screen.getByRole('button', { name: 'Table' }))
    list.unmount()
    const detail = render(<PurchaseSearchList {...data} baseHref="/items/a" />)
    await user.click(screen.getByRole('button', { name: 'Cards' }))
    detail.unmount()
    render(<PurchaseSearchList {...data} />)
    expect(screen.getByTestId('purchase-table')).toBeTruthy()
  })

  it('reruns an active search after a revision and ignores an older response', async () => {
    const user = userEvent.setup()
    let resolveOld!: (value: Purchase[]) => void
    const runSearch = vi.fn()
      .mockImplementationOnce(() => new Promise<Purchase[]>((resolve) => { resolveOld = resolve }))
      .mockResolvedValue([{ ...purchase, id: 'new-result' }])
    render(<PurchaseSearchList {...props} runSearch={runSearch} />)

    await user.type(screen.getByPlaceholderText('Search purchases'), 'whisky')
    await waitFor(() => expect(runSearch).toHaveBeenCalledTimes(1))
    act(() => { window.dispatchEvent(new Event('boozer:data-revision')) })
    await waitFor(() => expect(runSearch).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByText('new-result')).toBeTruthy())
    await act(async () => { resolveOld([{ ...purchase, id: 'stale-result' }]) })
    expect(screen.queryByText('stale-result')).toBeNull()
    expect(screen.getByText('new-result')).toBeTruthy()
  })

  it('does not fetch ranges when there are no purchases', () => {
    render(<PurchaseSearchList {...props} />)

    expect(mocks.loadRanges).not.toHaveBeenCalled()
    expect(screen.queryByTestId('purchase-card')).toBeNull()
  })

  it('fetches ranges only for cards and refreshes them when returning from table view', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('boozer:purchases-view-mode', 'table')
    render(<PurchaseSearchList {...props} initialPurchases={[purchase]} />)

    expect(screen.getByTestId('purchase-table')).toBeTruthy()
    expect(mocks.loadRanges).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Cards' }))
    await waitFor(() => {
      expect(screen.getByTestId('purchase-card').getAttribute('data-color')).toBe('#16a34a')
    })
    expect(mocks.loadRanges).toHaveBeenCalledWith('item_id', ['item-1'])
    expect(mocks.loadRanges).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Table' }))
    expect(screen.queryByTestId('purchase-card')).toBeNull()
    expect(mocks.loadRanges).toHaveBeenCalledTimes(1)

    mocks.loadRanges.mockResolvedValue({
      data: [purchase, { ...purchase, unit_price_eur: '5.00' }],
    })
    await user.click(screen.getByRole('button', { name: 'Cards' }))
    await waitFor(() => {
      expect(screen.getByTestId('purchase-card').getAttribute('data-color')).toBe('#dc2626')
    })
    expect(mocks.loadRanges).toHaveBeenCalledTimes(2)
  })

  it('ignores a cancelled range request after switching views', async () => {
    const user = userEvent.setup()
    let resolveRanges!: (value: { data: PurchasePplInput[] }) => void
    mocks.loadRanges.mockReturnValueOnce(new Promise((resolve) => {
      resolveRanges = resolve
    }))
    render(<PurchaseSearchList {...props} initialPurchases={[purchase]} />)

    await user.click(screen.getByRole('button', { name: 'Table' }))
    await user.click(screen.getByRole('button', { name: 'Cards' }))
    await waitFor(() => {
      expect(screen.getByTestId('purchase-card').getAttribute('data-color')).toBe('#16a34a')
    })

    await act(async () => {
      resolveRanges({ data: [purchase, { ...purchase, unit_price_eur: '5.00' }] })
    })
    expect(screen.getByTestId('purchase-card').getAttribute('data-color')).toBe('#16a34a')
  })
})
