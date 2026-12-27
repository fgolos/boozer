'use client'

import { useLayoutEffect, useSyncExternalStore } from 'react'
import { ROUTES } from './routes'
import { safeNext } from './auth-next'

const sectionKey = 'boozer:catalog'
const tabKey = (path: string) => `boozer:tab:${path}`
const subscribe = () => () => {}

// The links are read on route changes, never from the server's render.
export function useTabHref(root: string, includeDetail = false) {
  return useSyncExternalStore(subscribe, () => {
    try {
      const path = safeNext(sessionStorage.getItem(tabKey(includeDetail ? 'catalog' : root)), root)
      const pathname = path.split('?')[0]
      if (includeDetail && pathname.startsWith(`${root}/`) && /^\/(items|stores)\/[^/]+$/.test(pathname)) return path
      return pathname === root ? path : root
    } catch {
      return root
    }
  }, () => root)
}

export function useCatalogSection() {
  return useSyncExternalStore(subscribe, () => {
    try {
      return localStorage.getItem(sectionKey) === ROUTES.stores ? ROUTES.stores : ROUTES.items
    } catch {
      return ROUTES.items
    }
  }, () => ROUTES.items)
}

const positions = new Map<string, number>()

export function useTabMemory(path: string, href: string) {
  useLayoutEffect(() => {
    try {
      const section = /^\/(items|stores)(?:\/[^/]+)?$/.exec(path)
      if (section) {
        localStorage.setItem(sectionKey, `/${section[1]}`)
        sessionStorage.setItem(tabKey('catalog'), href)
      }
      if (!path.slice(1).includes('/')) sessionStorage.setItem(tabKey(path), href)
    } catch {
      // Storage is optional; ordinary links and browser history still work.
    }

    function record() {
      if (location.pathname !== path) return
      const y = window.scrollY
      if (y > 0) {
        positions.set(href, y)
        if (positions.size > 50) positions.delete(positions.keys().next().value!)
      } else positions.delete(href)
    }
    window.addEventListener('scroll', record, { passive: true })
    return () => window.removeEventListener('scroll', record)
  }, [path, href])

  useLayoutEffect(() => {
    const top = positions.get(href) ?? 0
    if (!top) return
    // A filtered purchase list is initially empty. Wait for the rows, unless the user takes over.
    const observer = new ResizeObserver(restore)
    function stop() {
      observer.disconnect()
      window.removeEventListener('pointerdown', stop)
      window.removeEventListener('keydown', stop)
      window.removeEventListener('wheel', stop)
    }
    function restore() {
      window.scrollTo({ top })
      if (window.scrollY >= top - 1) stop()
    }
    observer.observe(document.body)
    window.addEventListener('pointerdown', stop)
    window.addEventListener('keydown', stop)
    window.addEventListener('wheel', stop)
    return stop
  }, [href])
}
