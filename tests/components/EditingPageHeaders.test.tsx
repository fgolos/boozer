import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import EditItemPage, { metadata as editItemMetadata } from '@/app/items/[id]/page'
import EditStorePage, { metadata as editStoreMetadata } from '@/app/stores/[id]/page'
import EditPurchasePage, { metadata as editPurchaseMetadata } from '@/app/purchases/[id]/edit/page'
import NewItemPage, { metadata as newItemMetadata } from '@/app/items/new/page'
import NewStorePage, { metadata as newStoreMetadata } from '@/app/stores/new/page'
import NewPurchasePage, { metadata as newPurchaseMetadata } from '@/app/purchases/new/page'

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => {
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      limit: () => query,
      single: async () => ({ data: { id: 'entity-id' } }),
      maybeSingle: async () => ({ data: null }),
      then: (resolve: (value: { data: [] }) => void) => resolve({ data: [] }),
    }
    return {
      auth: { getUser: async () => ({ data: { user: { id: 'user-id' } } }) },
      from: () => query,
    }
  },
}))

vi.mock('@/components/BottomNav', () => ({ default: () => null }))
vi.mock('@/app/items/[id]/ItemDetailHeader', () => ({ default: () => null }))
vi.mock('@/app/items/[id]/ItemPurchasesSearchList', () => ({ default: () => null }))
vi.mock('@/app/stores/[id]/StoreDetailHeader', () => ({ default: () => null }))
vi.mock('@/app/stores/[id]/StorePurchasesSearchList', () => ({ default: () => null }))
vi.mock('@/app/purchases/_components/PurchaseForm', () => ({ default: () => null }))
vi.mock('@/app/items/new/NewItemForm', () => ({ default: () => null }))
vi.mock('@/app/stores/new/NewStoreForm', () => ({ default: () => null }))

const pages = [
  { Page: EditItemPage, metadata: editItemMetadata, title: 'Edit Item', fallback: '/items' },
  { Page: EditStorePage, metadata: editStoreMetadata, title: 'Edit Store', fallback: '/stores' },
  { Page: EditPurchasePage, metadata: editPurchaseMetadata, title: 'Edit Purchase', fallback: '/purchases' },
  { Page: NewItemPage, metadata: newItemMetadata, title: 'Add Item', fallback: '/items' },
  { Page: NewStorePage, metadata: newStoreMetadata, title: 'Add Store', fallback: '/stores' },
  { Page: NewPurchasePage, metadata: newPurchaseMetadata, title: 'Add Purchase', fallback: '/purchases' },
]

describe.each(pages)('$title header', ({ Page, metadata, title, fallback }) => {
  it('matches the browser title and provides Cancel to the corresponding list', async () => {
    render(await Page({
      params: Promise.resolve({ id: 'entity-id' }),
      searchParams: Promise.resolve({}),
    }))

    expect(metadata.title).toBe(title)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title)
    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe(fallback)
  })

  it('preserves the return destination including search parameters', async () => {
    const returnTo = '/purchases?q=wine'
    render(await Page({
      params: Promise.resolve({ id: 'entity-id' }),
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
