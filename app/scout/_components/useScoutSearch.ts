'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { getScoutPurchaseReferences } from '@/lib/actions/scout'
import type { PurchaseReference } from '@/lib/scout-ui/purchase-match'
import { applySearchEvent, ScoutSearchError, searchStarting, streamScoutSearch, type ScoutSearchState } from '@/lib/scout-ui/stream'

export type ScoutSearch = {
  /** Increments per search, so views can reset per-search state such as a frozen order. */
  id: number
  state: ScoutSearchState
  references: PurchaseReference[]
  /** HTTP status of a rejected search, e.g. 401 when the session expired. */
  status?: number
}

const RESTORE_MAX_AGE_MS = 10 * 60_000

// The last finished search, kept in memory so returning to Scout within the tab shows it again
// without new retailer requests. A reload starts clean.
let lastSearch: { search: ScoutSearch; finishedAt: number } | null = null
let nextId = 1

export function recallSearch(query: string, now = Date.now()): ScoutSearch | null {
  if (!lastSearch || now - lastSearch.finishedAt > RESTORE_MAX_AGE_MS) return null
  return lastSearch.search.state.query === query.trim() ? lastSearch.search : null
}

export function forgetSearches() {
  lastSearch = null
}

/**
 * Runs one Scout search at a time. Starting another search aborts the previous request, and
 * events of an aborted request are ignored, so an older response never mixes into a newer one.
 */
export function useScoutSearch(initialQuery: string | null) {
  const [search, setSearch] = useState<ScoutSearch | null>(() => (initialQuery ? recallSearch(initialQuery) : null))
  const controllerRef = useRef<AbortController | null>(null)

  const run = useCallback((rawQuery: string, { refresh = false }: { refresh?: boolean } = {}) => {
    const query = rawQuery.trim()
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    const live = () => !controller.signal.aborted

    let current: ScoutSearch = { id: nextId++, state: searchStarting(query), references: [] }
    const update = (next: ScoutSearch) => {
      current = next
      setSearch(next)
    }
    update(current)

    getScoutPurchaseReferences(query)
      .then((result) => {
        if (live() && result.success) update({ ...current, references: result.data })
      })
      // A missing comparison is harmless; offers still show.
      .catch(() => {})

    streamScoutSearch(query, {
      refresh,
      signal: controller.signal,
      onEvent: (event) => {
        if (live()) update({ ...current, state: applySearchEvent(current.state, event) })
      },
    })
      .then(() => {
        if (live()) lastSearch = { search: current, finishedAt: Date.now() }
      })
      .catch((error: unknown) => {
        if (!live()) return
        const known = error instanceof ScoutSearchError
        update({
          ...current,
          status: known ? error.status : undefined,
          state: {
            ...current.state,
            done: true,
            error: known ? error.message : 'Search failed. Check your connection and try again.',
          },
        })
      })
  }, [])

  const clear = useCallback(() => {
    controllerRef.current?.abort()
    lastSearch = null
    setSearch(null)
  }, [])

  useEffect(() => () => controllerRef.current?.abort(), [])

  return { search, run, clear }
}
