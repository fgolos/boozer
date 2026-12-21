import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import BottomNav from '@/components/BottomNav'

vi.mock('next/navigation', () => ({
  usePathname: () => '/items',
  useSearchParams: () => new URLSearchParams('q=wine'),
}))

describe('BottomNav', () => {
  it('keeps the Add action accessible and preserves its return destination', () => {
    render(<BottomNav />)

    expect(screen.getByRole('link', { name: 'Add' }).getAttribute('href'))
      .toBe('/items/new?returnTo=%2Fitems%3Fq%3Dwine')
  })
})
