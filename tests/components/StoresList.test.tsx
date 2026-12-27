import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import StoresList from '@/app/stores/StoresList'
import type { Store } from '@/lib/types'

it('keeps rows, detail and map links available while location is pending and supports filtering', () => {
  const geolocation = Object.getOwnPropertyDescriptor(navigator, 'geolocation')
  const getCurrentPosition = vi.fn()
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
  const stores: (Store & { purchase_count: number })[] = [
    { id: 'one', user_id: 'owner', created_at: '', updated_at: '', name: 'Maxima Mindaugo', geo_lat: 54.7, geo_lng: 25.3, purchase_count: 3 },
    { id: 'two', user_id: 'owner', created_at: '', updated_at: '', name: 'Baltic XL', geo_lat: null, geo_lng: null, purchase_count: 2 },
  ]
  try {
    render(<StoresList stores={stores} />)
    expect(getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status').textContent).toContain('Finding your location')
    const detail = screen.getByRole('link', { name: /Maxima Mindaugo 3 purchases/i })
    const map = screen.getByRole('link', { name: 'Open Maxima Mindaugo in maps' })
    expect(detail.getAttribute('href')).toContain('/stores/one')
    expect(map.closest('li')).toBe(detail.closest('li'))
    expect(detail.contains(map)).toBe(false)
    expect(map.getAttribute('target')).toBe('_blank')
    expect(map.getAttribute('href')).toContain('query=54.7,25.3')
    expect(screen.getByText('3 purchases').parentElement?.contains(map)).toBe(true)
    expect(screen.queryByRole('link', { name: /Open Baltic XL in maps/ })).toBeNull()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search stores by name' }), { target: { value: 'baltic' } })
    expect(screen.queryByText('Maxima Mindaugo')).toBeNull()
    expect(location.search).toBe('?q=baltic')
    expect(screen.getByRole('link', { name: /Baltic XL/i }).getAttribute('href'))
      .toBe('/stores/two?returnTo=%2Fstores%3Fq%3Dbaltic')
  } finally {
    if (geolocation) Object.defineProperty(navigator, 'geolocation', geolocation)
    else Reflect.deleteProperty(navigator, 'geolocation')
  }
})
