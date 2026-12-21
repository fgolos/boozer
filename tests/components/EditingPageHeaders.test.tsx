import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import EditItemPage, { metadata as editItemMetadata } from '@/app/items/[id]/page'
import EditStorePage, { metadata as editStoreMetadata } from '@/app/stores/[id]/page'
import EditPurchasePage, { metadata as editPurchaseMetadata } from '@/app/purchases/[id]/edit/page'
import NewItemPage, { metadata as newItemMetadata } from '@/app/items/new/page'
import NewStorePage, { metadata as newStoreMetadata } from '@/app/stores/new/page'
import NewPurchasePage, { metadata as newPurchaseMetadata } from '@/app/purchases/new/page'

const { eq, single, getUser } = vi.hoisted(() => ({ eq: vi.fn(), single: vi.fn(), getUser: vi.fn() }))
const purchaseId = '12345678-1234-1234-1234-123456789abc'

beforeEach(() => {
  eq.mockClear()
  single.mockReset().mockResolvedValue({ data: { id: purchaseId } })
  getUser.mockReset().mockResolvedValue({ id: 'user-id' })
})

vi.mock('@/lib/neon/server', () => ({
  getUser,
  createClient: async () => {
    const query = {
      select: () => query,
      eq: (field: string, value: string) => { eq(field, value); return query },
      order: () => query,
      limit: () => query,
      single,
      maybeSingle: async () => ({ data: null }),
      then: (resolve: (value: { data: [] }) => void) => resolve({ data: [] }),
    }
    return {
      from: () => query,
    }
  },
}))

vi.mock('@/components/BottomNav', () => ({ default: () => <nav aria-label="Bottom navigation" /> }))
vi.mock('@/app/items/[id]/ItemDetailHeader', () => ({ default: ({ returnTo }: { returnTo: string | null }) => <a href={returnTo ?? '/items'}>Cancel</a> }))
vi.mock('@/app/items/[id]/ItemPurchasesSearchList', () => ({ default: () => null }))
vi.mock('@/app/stores/[id]/StoreDetailHeader', () => ({ default: ({ returnTo }: { returnTo: string | null }) => <a href={returnTo ?? '/stores'}>Cancel</a> }))
vi.mock('@/app/stores/[id]/StorePurchasesSearchList', () => ({ default: () => null }))
vi.mock('@/app/purchases/_components/PurchaseForm', () => ({ default: ({ cancelHref }: { cancelHref: string }) => <a href={cancelHref}>Cancel</a> }))
vi.mock('@/app/items/new/NewItemForm', () => ({ default: ({ returnTo }: { returnTo: string | null }) => <a href={returnTo ?? '/items'}>Cancel</a> }))
vi.mock('@/app/stores/new/NewStoreForm', () => ({ default: ({ returnTo }: { returnTo: string | null }) => <a href={returnTo ?? '/stores'}>Cancel</a> }))

const pages = [
  { Page: EditItemPage, metadata: editItemMetadata, title: 'Edit Item', fallback: '/items' },
  { Page: EditStorePage, metadata: editStoreMetadata, title: 'Edit Store', fallback: '/stores' },
  { Page: EditPurchasePage, metadata: editPurchaseMetadata, title: 'Edit Purchase', fallback: '/purchases' },
  { Page: NewItemPage, metadata: newItemMetadata, title: 'Add Item', fallback: '/items' },
  { Page: NewStorePage, metadata: newStoreMetadata, title: 'Add Store', fallback: '/stores' },
  { Page: NewPurchasePage, metadata: newPurchaseMetadata, title: 'Add Purchase', fallback: '/purchases' },
]

describe.each(pages)('$title header', ({ Page, metadata, title, fallback }) => {
  it('matches the browser title and provides Cancel outside the header', async () => {
    render(await Page({
      params: Promise.resolve({ id: purchaseId }),
      searchParams: Promise.resolve({}),
    }))

    expect(metadata.title).toBe(title)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe(fallback)
    expect(screen.getByRole('link', { name: 'Cancel' }).closest('header')).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Bottom navigation' })).toBeNull()
  })

  it('preserves the return destination including search parameters', async () => {
    const returnTo = '/purchases?q=wine'
    render(await Page({
      params: Promise.resolve({ id: purchaseId }),
      searchParams: Promise.resolve({ returnTo }),
    }))

    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe(returnTo)
  })
})

it('cancels a wishlist purchase back to Home', async () => {
  render(await NewPurchasePage({
    searchParams: Promise.resolve({ from_wishlist: 'wishlist-id' }),
  }))

  expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe('/')
})

it('prefers an explicit return destination for a wishlist purchase', async () => {
  const returnTo = '/?q=wine'
  render(await NewPurchasePage({
    searchParams: Promise.resolve({ from_wishlist: 'wishlist-id', returnTo }),
  }))

  expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe(returnTo)
})

describe('Direct purchase route authorization', () => {
  const page = (id = purchaseId, returnTo?: string) => EditPurchasePage({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve({ returnTo }),
  })

  it('scopes the purchase and latest store reads to the authenticated owner', async () => {
    await page()
    expect(eq).toHaveBeenCalledWith('id', purchaseId)
    expect(eq).toHaveBeenCalledWith('user_id', 'user-id')
    expect(eq.mock.calls.filter(([field]) => field === 'user_id')).toHaveLength(2)
  })

  it('does not query an invalid purchase ID', async () => {
    await expect(page('invalid')).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
    expect(eq).not.toHaveBeenCalled()
  })

  it('returns the same 404 for an unknown or inaccessible purchase', async () => {
    single.mockResolvedValueOnce({ data: null, error: { code: 'PGRST116' } })
    await expect(page()).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
    expect(eq).toHaveBeenCalledWith('user_id', 'user-id')
  })

  it('redirects signed-out visitors without querying private data', async () => {
    getUser.mockResolvedValueOnce(null)
    await expect(page()).rejects.toMatchObject({
      digest: expect.stringContaining('/login?next=' + encodeURIComponent('/purchases/' + purchaseId + '/edit'))
    })
    expect(eq).not.toHaveBeenCalled()
  })

  it('does not use an external Cancel destination', async () => {
    render(await page(purchaseId, '//evil.example'))
    expect(screen.getByRole('link', {name: 'Cancel'}).getAttribute('href')).toBe('/purchases')
  })
})
