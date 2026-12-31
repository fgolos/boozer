import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import EditItemPage, { generateMetadata as itemMetadata } from '@/app/items/[id]/page'
import EditStorePage, { generateMetadata as storeMetadata } from '@/app/stores/[id]/page'
import EditPurchasePage, { metadata as editPurchaseMetadata } from '@/app/purchases/[id]/edit/page'
import NewItemPage, { metadata as newItemMetadata } from '@/app/items/new/page'
import NewStorePage, { metadata as newStoreMetadata } from '@/app/stores/new/page'
import NewPurchasePage, { metadata as newPurchaseMetadata } from '@/app/purchases/new/page'

const { eq, single, getUser, readWishlist, readItems } = vi.hoisted(() => ({
  eq: vi.fn(), single: vi.fn(), getUser: vi.fn(), readWishlist: vi.fn(), readItems: vi.fn(),
}))
const purchaseId = '12345678-1234-1234-1234-123456789abc'

beforeEach(() => {
  eq.mockClear()
  single.mockReset().mockResolvedValue({ data: { id: purchaseId } })
  getUser.mockReset().mockResolvedValue({ id: 'user-id' })
  readWishlist.mockReset().mockResolvedValue({ data: null })
  readItems.mockReset().mockResolvedValue({ data: [] })
})

vi.mock('@/lib/neon/server', () => ({
  getUser,
  createClient: async () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: (field: string, value: string) => { eq(field, value); return query },
        ilike: readItems,
        order: () => query,
        limit: () => query,
        range: () => query,
        single,
        maybeSingle: table === 'wishlist_entries' ? readWishlist : async () => ({ data: null }),
        then: (resolve: (value: { data: [] }) => void) => resolve({ data: [] }),
      }
      return query
    },
  }),
}))

vi.mock('@/components/BottomNav', () => ({ default: () => <nav aria-label="Bottom navigation" /> }))
vi.mock('@/app/items/[id]/ItemDetailHeader', () => ({ default: ({ returnTo }: { returnTo: string | null }) => <a href={returnTo ?? '/items'}>Cancel</a> }))
vi.mock('@/app/items/[id]/ItemPurchasesSearchList', () => ({ default: () => null }))
vi.mock('@/app/stores/[id]/StoreDetailHeader', () => ({ default: ({ returnTo }: { returnTo: string | null }) => <a href={returnTo ?? '/stores'}>Cancel</a> }))
vi.mock('@/app/stores/[id]/StorePurchasesSearchList', () => ({ default: () => null }))
vi.mock('@/app/purchases/_components/PurchaseForm', () => ({
  default: ({ cancelHref, wishlist }: { cancelHref: string; wishlist?: { productUrl: string | null; matches: { id: string }[] } }) =>
    <><a href={cancelHref}>Cancel</a>{wishlist && <input aria-label="Product URL" defaultValue={wishlist.productUrl ?? ''} />}{wishlist?.matches.map(item => <span key={item.id}>{item.id}</span>)}</>,
}))
vi.mock('@/app/items/new/NewItemForm', () => ({ default: ({ returnTo }: { returnTo: string | null }) => <a href={returnTo ?? '/items'}>Cancel</a> }))
vi.mock('@/app/stores/new/NewStoreForm', () => ({ default: ({ returnTo }: { returnTo: string | null }) => <a href={returnTo ?? '/stores'}>Cancel</a> }))

const pages = [
  { Page: EditPurchasePage, metadata: editPurchaseMetadata, title: 'Edit Purchase', fallback: '/purchases' },
  { Page: NewItemPage, metadata: newItemMetadata, title: 'Add Item', fallback: '/items' },
  { Page: NewStorePage, metadata: newStoreMetadata, title: 'Add Store', fallback: '/stores' },
  { Page: NewPurchasePage, metadata: newPurchaseMetadata, title: 'Add Purchase', fallback: '/purchases' },
]

describe.each([
  { Page: EditItemPage, metadata: itemMetadata, title: 'Item', root: '/items' },
  { Page: EditStorePage, metadata: storeMetadata, title: 'Store', root: '/stores' },
])('$title detail', ({ Page, metadata, title, root }) => {
  const params = Promise.resolve({ id: purchaseId })
  const query = { q: 'rum', returnTo: `${root}?q=gin` }
  const read = `${root}/${purchaseId}?q=rum&returnTo=${encodeURIComponent(query.returnTo)}`

  it('opens read-first with a filtered Catalog return, navigation and explicit Edit link', async () => {
    single.mockResolvedValueOnce({ data: { id: purchaseId, name: 'Long name' } })
    const searchParams = Promise.resolve(query)
    render(await Page({ params, searchParams }))
    expect((await metadata({ searchParams })).title).toBe(title)
    expect(screen.getByRole('heading', { name: 'Long name' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Catalog' }).getAttribute('href')).toBe(query.returnTo)
    expect(screen.getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe(`${read}&edit=1`)
    expect(screen.queryByText('Cancel')).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Bottom navigation' })).toBeTruthy()
  })

  it('opens edit directly and cancels to the same filtered detail', async () => {
    const searchParams = Promise.resolve({ ...query, edit: '1' })
    render(await Page({ params, searchParams }))
    expect((await metadata({ searchParams })).title).toBe(`Edit ${title}`)
    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe(read)
    expect(screen.queryByRole('navigation')).toBeNull()
  })
})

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

it("passes prefill from the authenticated owner's Wishlist entry", async () => {
  const productUrl = 'https://example.com/products/rum'
  readWishlist.mockResolvedValueOnce({ data: { id: 'wishlist-id', text: 'Rum', notes: productUrl } })
  readItems.mockResolvedValueOnce({ data: [{ id: 'matched', name: ' RUM ' }, { id: 'partial', name: 'Spiced Rum' }] })
  render(await NewPurchasePage({ searchParams: Promise.resolve({ from_wishlist: 'wishlist-id' }) }))

  expect(eq).toHaveBeenCalledWith('id', 'wishlist-id')
  expect(eq).toHaveBeenCalledWith('user_id', 'user-id')
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Product URL' }).value).toBe(productUrl)
  expect(screen.getByText('matched')).toBeTruthy()
  expect(screen.queryByText('partial')).toBeNull()
  expect(eq.mock.calls.filter(([field]) => field === 'user_id')).toHaveLength(2)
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
