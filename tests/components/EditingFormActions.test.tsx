import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteItem } from '@/lib/actions/items'
import { deleteStore } from '@/lib/actions/stores'
import ItemDetailHeader from '@/app/items/[id]/ItemDetailHeader'
import StoreDetailHeader from '@/app/stores/[id]/StoreDetailHeader'
import type { Item, Store } from '@/lib/types'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/actions/items', () => ({ deleteItem: vi.fn(), updateItem: vi.fn() }))
vi.mock('@/lib/actions/stores', () => ({ deleteStore: vi.fn(), updateStore: vi.fn() }))

vi.mock('@/components/ItemForm', async () => {
  const { default: FormActions } = await import('@/components/FormActions')
  return { default: (props: React.ComponentProps<typeof FormActions>) => <FormActions {...props} saving={false} /> }
})
vi.mock('@/components/StoreForm', async () => {
  const { default: FormActions } = await import('@/components/FormActions')
  return { default: (props: React.ComponentProps<typeof FormActions>) => <FormActions {...props} saving={false} /> }
})

const item: Item = {
  id: 'item-1', user_id: 'user-1', name: 'Item', category: 'Whiskey',
  manufacturer_url: null, diffords_url: null, created_at: '', updated_at: '',
}
const store: Store = {
  id: 'store-1', user_id: 'user-1', name: 'Store', geo_lat: null, geo_lng: null,
  created_at: '', updated_at: '',
}

describe.each([
  { title: 'item', component: <ItemDetailHeader item={item} returnTo="/items?q=wine" />, href: '/items?q=wine' },
  { title: 'store', component: <StoreDetailHeader store={store} returnTo="/stores?q=wine" />, href: '/stores?q=wine' },
])('Edit $title actions', ({ component, href }) => {
  it('keeps Delete separate, confirms and reports a blocked deletion', async () => {
    const user = userEvent.setup()
    const remove = vi.mocked(href.startsWith('/items') ? deleteItem : deleteStore)
    remove.mockResolvedValueOnce({ success: false, error: 'Still in use' })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    render(component)
    const cancel = screen.getByRole('link', { name: 'Cancel' })
    expect(cancel.getAttribute('href')).toBe(href)
    expect(cancel.closest('.fixed')).not.toBeNull()
    const button = screen.getByRole('button', { name: /^Delete / })
    expect(button.closest('.fixed')).toBeNull()
    await user.click(button)
    expect(remove).not.toHaveBeenCalled()
    await user.click(button)
    expect(remove).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert').textContent).toContain('Still in use')
    confirm.mockRestore()
  })
})
