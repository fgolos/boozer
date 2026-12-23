'use client'

import { useSyncExternalStore } from 'react'

type Update<T> = T | ((current: T) => T)

/** A namespaced localStorage value shared by every component that reads it. */
export function createStoredValue<T>(key: string, fallback: T, parse: (raw: unknown) => T) {
  let snapshot: T | undefined
  const listeners = new Set<() => void>()

  const read = (): T => {
    try {
      const raw = window.localStorage.getItem(key)
      return raw == null ? fallback : parse(JSON.parse(raw))
    } catch {
      return fallback
    }
  }

  const get = (): T => {
    if (snapshot === undefined) snapshot = read()
    return snapshot
  }

  const set = (next: Update<T>) => {
    snapshot = typeof next === 'function' ? (next as (current: T) => T)(get()) : next
    try {
      window.localStorage.setItem(key, JSON.stringify(snapshot))
    } catch {
      // Storage can be full or disabled; the value still applies for this visit.
    }
    listeners.forEach((listener) => listener())
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key) return
      snapshot = undefined
      listener()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(listener)
      window.removeEventListener('storage', onStorage)
    }
  }

  return {
    key,
    get,
    set,
    /** Forget the in-memory snapshot so the next read comes from storage. */
    reset: () => { snapshot = undefined },
    useValue: () => useSyncExternalStore(subscribe, get, () => fallback),
  }
}
