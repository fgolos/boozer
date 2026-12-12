import { act, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import GeoLocator from '@/components/GeoLocator'
import type { Store } from '@/lib/types'

const geo = vi.hoisted(() => ({
  nearbyStores: [],
  lastUpdatedAt: 0,
  setNearbyStore: vi.fn(),
  setNearbyStores: vi.fn(),
  setLoading: vi.fn(),
  setLastUpdatedAt: vi.fn(),
  setKeepNearbyWhileRefreshing: vi.fn(),
}))
vi.mock('@/lib/context/GeoContext', () => ({ useGeo: () => geo }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('locates the first added store and recalculates refreshed stores without requesting location again', () => {
  const getCurrentPosition = vi.fn((success: PositionCallback) => {
    success({ coords: { latitude: 1, longitude: 1 } } as GeolocationPosition)
  })
  vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } })
  const store: Store = {
    id: 'store', user_id: 'owner', name: 'Nearby', geo_lat: 1, geo_lng: 1,
    created_at: '', updated_at: '',
  }
  const { rerender } = render(<GeoLocator stores={[]} />)
  expect(getCurrentPosition).not.toHaveBeenCalled()
  act(() => rerender(<GeoLocator stores={[store]} />))
  expect(getCurrentPosition).toHaveBeenCalledOnce()
  expect(geo.setNearbyStore).toHaveBeenLastCalledWith(store)

  const updated = { ...store, name: 'Updated' }
  rerender(<GeoLocator stores={[updated]} />)
  expect(getCurrentPosition).toHaveBeenCalledOnce()
  expect(geo.setNearbyStore).toHaveBeenLastCalledWith(updated)
})
