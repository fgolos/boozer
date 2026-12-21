import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import StoreForm from '@/components/StoreForm'
import type { ActionResult, Store } from '@/lib/types'

vi.mock('@/lib/actions/stores', () => ({
  parseGoogleMapsUrl: vi.fn(),
}))

const store: Store = {
  id: 'store-1',
  user_id: 'user-1',
  name: 'Test Store',
  geo_lat: null,
  geo_lng: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

type Values = Pick<Store, 'name' | 'geo_lat' | 'geo_lng'>

function setup(initialValues?: Partial<Values>) {
  const user = userEvent.setup()
  const onSubmit = vi.fn<(values: Values) => Promise<ActionResult<Store>>>(
    async (values) => ({ success: true, data: { ...store, ...values } }),
  )
  const onSuccess = vi.fn()
  render(
    <StoreForm
      initialValues={initialValues}
      submitLabel="Save"
      submittingLabel="Saving"
      onSubmit={onSubmit}
      onSuccess={onSuccess}
    />,
  )
  return {
    user,
    onSubmit,
    onSuccess,
    name: screen.getByPlaceholderText("e.g. O'Brien's"),
    coordinates: screen.getByPlaceholderText('e.g. 48.8566,2.3522'),
    save: screen.getByRole('button', { name: 'Save' }),
  }
}

describe('StoreForm: optional geolocation', () => {
  it('provides a Cancel link in the form actions', () => {
    setup()
    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe('/stores')
  })

  it.each(['', '   '])('allows blank coordinates (%j)', async (value) => {
    const { user, name, coordinates, save, onSubmit, onSuccess } = setup()
    await user.type(name, '  Test Store  ')
    if (value) await user.type(coordinates, value)
    await user.click(save)
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
        name: 'Test Store', geo_lat: null, geo_lng: null,
      })
      expect(onSuccess).toHaveBeenCalledExactlyOnceWith(store)
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('still requires a store name when coordinates are omitted', async () => {
    const { user, save, onSubmit } = setup()
    await user.click(save)
    expect(screen.getByRole('alert').textContent).toContain('Store name is required.')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it.each([
    { input: '54.7, 25.3', lat: 54.7, lng: 25.3 },
    { input: '0,0', lat: 0, lng: 0 },
    { input: '-90,-180', lat: -90, lng: -180 },
    { input: '90,180', lat: 90, lng: 180 },
  ])('submits valid coordinates $input', async ({ input, lat, lng }) => {
    const { user, coordinates, save, onSubmit } = setup({ name: 'Test Store' })
    await user.type(coordinates, input)
    expect(screen.getByRole('link', { name: 'Map' }).getAttribute('href'))
      .toBe(`https://www.google.com/maps?q=${lat},${lng}`)
    await user.click(save)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      name: 'Test Store', geo_lat: lat, geo_lng: lng,
    }))
  })

  it.each([
    'not coordinates', '54.7', '54.7,', ',25.3', ',', '54.7, ,', '54.7,25.3,1',
    'NaN,25.3', '54.7,Infinity', '90.1,25.3', '-90.1,25.3',
    '54.7,180.1', '54.7,-180.1',
  ])('rejects invalid coordinates %j', async (value) => {
    const { user, coordinates, save, onSubmit, onSuccess } = setup({ name: 'Test Store' })
    await user.type(coordinates, value)
    expect(screen.queryByRole('link', { name: 'Map' })).toBeNull()
    await user.click(save)
    expect(screen.getByRole('alert').textContent).toContain('Invalid coordinates.')
    expect(onSubmit).not.toHaveBeenCalled()
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it('allows clearing existing coordinates when editing', async () => {
    const { user, coordinates, save, onSubmit } = setup({
      name: 'Test Store', geo_lat: 54.7, geo_lng: 25.3,
    })
    expect((coordinates as HTMLInputElement).value).toBe('54.7,25.3')
    await user.clear(coordinates)
    expect(screen.queryByRole('link', { name: 'Map' })).toBeNull()
    await user.click(save)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      name: 'Test Store', geo_lat: null, geo_lng: null,
    }))
  })

  it('allows correcting invalid coordinates by clearing the optional field', async () => {
    const { user, coordinates, save, onSubmit } = setup({ name: 'Test Store' })
    await user.type(coordinates, '54.7,')
    await user.click(save)
    expect(screen.getByRole('alert').textContent).toContain('Invalid coordinates.')
    expect(onSubmit).not.toHaveBeenCalled()
    await user.clear(coordinates)
    expect(screen.queryByRole('alert')).toBeNull()
    await user.click(save)
    await waitFor(() => expect(onSubmit).toHaveBeenCalledExactlyOnceWith({
      name: 'Test Store', geo_lat: null, geo_lng: null,
    }))
  })
})
