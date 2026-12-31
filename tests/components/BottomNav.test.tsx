import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BottomNav from '@/components/BottomNav'

let path = '/items'
vi.mock('next/navigation', () => ({
  usePathname: () => path,
  useSearchParams: () => new URLSearchParams('q=wine'),
}))

describe('BottomNav', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    path = '/items'
  })

  it('shows five equal primary tabs in order without a central Add button', () => {
    render(<BottomNav />)

    expect(screen.getAllByRole('link').map(link => link.textContent))
      .toEqual(['Home', 'My Bar', 'Purchases', 'Scout', 'Catalog'])
    expect(screen.queryByRole('link', { name: /^Add/ })).toBeNull()
  })

  it('returns to the remembered filtered My Bar list', () => {
    path = '/bar'
    render(<BottomNav />).unmount()
    path = '/'
    render(<BottomNav />)
    const bar = screen.getByRole('link', { name: 'My Bar' })
    expect(bar.getAttribute('href')).toBe('/bar?q=wine')
    expect(bar.getAttribute('aria-current')).toBeNull()
  })

  it('restores the last filtered section and Scout query without requesting a search', () => {
    path = '/stores'
    render(<BottomNav />).unmount()
    path = '/scout'
    render(<BottomNav />).unmount()
    path = '/'
    render(<BottomNav />)
    expect(screen.getByRole('link', { name: 'Catalog' }).getAttribute('href')).toBe('/stores?q=wine')
    expect(screen.getByRole('link', { name: 'Scout' }).getAttribute('href')).toBe('/scout?q=wine')
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('aria-current')).toBe('page')
  })

  it.each(['items', 'stores'])('keeps Catalog active on /%s detail', section => {
    path = `/${section}/abc`
    render(<BottomNav />)
    expect(screen.getByRole('link', { name: 'Catalog' }).getAttribute('aria-current')).toBe('page')
  })

  it('waits for delayed results before restoring a scrolled list', () => {
    path = '/purchases'
    history.replaceState(null, '', '/purchases?q=wine')
    let resize!: ResizeObserverCallback
    const disconnect = vi.fn()
    vi.stubGlobal('ResizeObserver', class {
      constructor(callback: ResizeObserverCallback) { resize = callback }
      observe() {}
      disconnect = disconnect
    })
    const scroll = vi.fn()
    vi.stubGlobal('scrollTo', scroll)
    try {
      const list = render(<BottomNav />)
      vi.stubGlobal('scrollY', 927)
      window.dispatchEvent(new Event('scroll'))
      list.unmount()
      vi.stubGlobal('scrollY', 0)
      render(<BottomNav />)
      resize([], new ResizeObserver(resize))
      expect(disconnect).not.toHaveBeenCalled()
      vi.stubGlobal('scrollY', 927)
      resize([], new ResizeObserver(resize))
      expect(scroll).toHaveBeenCalledWith({ top: 927 })
      expect(disconnect).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
      history.replaceState(null, '', '/')
    }
  })
})
