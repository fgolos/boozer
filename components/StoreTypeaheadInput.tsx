'use client'

import { useState, useEffect, useRef, useCallback, useId } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import type { Store } from '@/lib/types'
import { GEO_THRESHOLD_METRES, haversineDistance } from '@/lib/geo'
import { route } from '@/lib/routes'

type UserCoords = {
  lat: number
  lng: number
}

type RankedStore = {
  store: Store
  distance: number | null
}

const MAX_DROPDOWN_RESULTS = 10

type Props = {
  value: Store | null
  onChange: (store: Store | null) => void
  onNewName?: (name: string | null) => void
  placeholder?: string
  prioritizedStoreId?: string | null
}

export default function StoreTypeaheadInput({
  value,
  onChange,
  onNewName,
  placeholder = 'Search or add store…',
  prioritizedStoreId = null,
}: Props) {
  const [draftQuery, setDraftQuery] = useState('')
  const [results, setResults] = useState<RankedStore[]>([])
  const [open, setOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const [userCoords, setUserCoords] = useState<UserCoords | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const listboxId = useId()
  const supabase = createClient()

  const query = value?.name ?? draftQuery

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        })
      },
      () => {
        setUserCoords(null)
      },
      { timeout: 5000, maximumAge: 60000 }
    )
  }, [])

  const rankStores = useCallback(
    (stores: Store[]): RankedStore[] => {
      const prioritizeStores = (rankedStores: RankedStore[]) => {
        if (!prioritizedStoreId) return rankedStores

        const prioritizedIndex = rankedStores.findIndex(
          ({ store }) => store.id === prioritizedStoreId
        )

        if (prioritizedIndex <= 0) return rankedStores

        const prioritizedStore = rankedStores[prioritizedIndex]
        return [
          prioritizedStore,
          ...rankedStores.slice(0, prioritizedIndex),
          ...rankedStores.slice(prioritizedIndex + 1),
        ]
      }

      if (!userCoords) {
        return prioritizeStores(
          stores
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((store) => ({ store, distance: null }))
        )
      }

      const storesWithGeo = stores
        .filter((store) => store.geo_lat != null && store.geo_lng != null)
        .map((store) => ({
          store,
          distance: haversineDistance(userCoords, {
            lat: store.geo_lat as number,
            lng: store.geo_lng as number,
          }),
        }))
        .sort((a, b) => a.distance - b.distance)

      const storesWithoutGeo = stores
        .filter((store) => store.geo_lat == null || store.geo_lng == null)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((store) => ({ store, distance: null }))

      return prioritizeStores([...storesWithGeo, ...storesWithoutGeo])
    },
    [prioritizedStoreId, userCoords]
  )

  const formatDistance = useCallback((distanceMetres: number | null) => {
    if (distanceMetres == null) return null
    if (distanceMetres < 1000) return `${Math.round(distanceMetres)} m`
    if (distanceMetres < 10000) return `${(distanceMetres / 1000).toFixed(1)} km`
    return `${Math.round(distanceMetres / 1000)} km`
  }, [])

  const search = useCallback(
    async (q: string) => {
      const trimmedQuery = q.trim()

      if (!q.trim()) {
        const { data } = await supabase
          .from('stores')
          .select('*')
          .order('name')
        setResults(rankStores(data ?? []))
        return
      }

      const { data } = await supabase
        .from('stores')
        .select('*')
        .ilike('name', `%${trimmedQuery}%`)
        .order('name')
      setResults(rankStores(data ?? []))
    },
    [rankStores, supabase]
  )

  useEffect(() => {
    const timer = setTimeout(() => {
      if (open) search(query)
    }, 300)
    return () => clearTimeout(timer)
  }, [query, open, search])

  const handleFocus = () => {
    setOpen(true)
    setHighlightedIndex(-1)
    search(query)
  }

  const handleClickOutside = useCallback((e: MouseEvent) => {
    if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
      setOpen(false)
    }
  }, [])

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [handleClickOutside])

  // Notify parent of pending new-store name whenever query doesn't match an existing store
  useEffect(() => {
    if (!onNewName) return

    // A selected value is always an existing store; never report it as a new pending name.
    if (value) {
      onNewName(null)
      return
    }

    const trimmed = query.trim()
    const isExact = results.some(({ store }) => store.name.toLowerCase() === trimmed.toLowerCase())
    if (trimmed && !isExact) {
      onNewName(trimmed)
    } else {
      onNewName(null)
    }
  }, [query, results, onNewName, value])

  const handleSelect = (store: Store) => {
    onChange(store)
    setDraftQuery('')
    onNewName?.(null)
    setOpen(false)
    setHighlightedIndex(-1)
  }

  const storeStatus = (() => {
    const trimmed = query.trim()
    if (!trimmed) return null

    const isSelectedStore =
      !!value && value.name.trim().toLowerCase() === trimmed.toLowerCase()

    if (!isSelectedStore) {
      return { text: 'New', tone: 'new' as const }
    }

    if (value?.geo_lat != null && value.geo_lng != null && userCoords) {
      const distance = haversineDistance(userCoords, {
        lat: value.geo_lat,
        lng: value.geo_lng,
      })
      const label = formatDistance(distance)
      if (label) {
        return { text: label, tone: 'muted' as const }
      }
    }

    return { text: 'Existing', tone: 'muted' as const }
  })()

  const visibleResults = results.slice(0, MAX_DROPDOWN_RESULTS)
  const activeDescendantId =
    highlightedIndex >= 0 && highlightedIndex < visibleResults.length
      ? `${listboxId}-option-${visibleResults[highlightedIndex].store.id}`
      : undefined

  useEffect(() => {
    if (!open) {
      setHighlightedIndex(-1)
      return
    }

    if (highlightedIndex === -1 && visibleResults.length > 0) {
      setHighlightedIndex(0)
      return
    }

    if (highlightedIndex >= visibleResults.length) {
      setHighlightedIndex(visibleResults.length - 1)
    }
  }, [open, highlightedIndex, visibleResults.length])

  useEffect(() => {
    if (!open || highlightedIndex < 0 || highlightedIndex >= visibleResults.length) {
      return
    }

    const key = visibleResults[highlightedIndex].store.id
    const optionEl = optionRefs.current.get(key)
    if (!optionEl) return

    optionEl.scrollIntoView({ block: 'nearest' })
  }, [open, highlightedIndex, visibleResults])

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={query}
        onChange={(e) => {
          const nextValue = e.target.value
          setDraftQuery(nextValue)

          const selectedName = value?.name.trim().toLowerCase()
          const typedName = nextValue.trim().toLowerCase()
          // If user edits away from the selected store name, switch back to "new/typing" mode.
          if (value && typedName !== selectedName) {
            onChange(null)
          }
        }}
        onFocus={handleFocus}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (open) {
              e.preventDefault()
              setOpen(false)
              setHighlightedIndex(-1)
            }
            return
          }

          if (e.key === 'ArrowDown') {
            e.preventDefault()
            if (!open) {
              setOpen(true)
              search(query)
            }
            setHighlightedIndex((prev) => {
              if (visibleResults.length === 0) return -1
              if (prev < 0) return 0
              return (prev + 1) % visibleResults.length
            })
            return
          }

          if (e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open) {
              setOpen(true)
              search(query)
            }
            setHighlightedIndex((prev) => {
              if (visibleResults.length === 0) return -1
              if (prev < 0) return visibleResults.length - 1
              return (prev - 1 + visibleResults.length) % visibleResults.length
            })
            return
          }

          if (e.key === 'Enter' && open && highlightedIndex >= 0 && highlightedIndex < visibleResults.length) {
            e.preventDefault()
            handleSelect(visibleResults[highlightedIndex].store)
            return
          }

          if (e.key === 'Tab') {
            setOpen(false)
            setHighlightedIndex(-1)
          }
        }}
        placeholder={placeholder}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-24 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeDescendantId}
      />
      {storeStatus ? (
        storeStatus.tone === 'muted' && value ? (
          <Link
            href={route.storeDetail(value.id)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs truncate max-w-[45%] text-indigo-500 hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {storeStatus.text}
          </Link>
        ) : (
          <span
            className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs truncate max-w-[45%] ${
              storeStatus.tone === 'new' ? 'text-amber-600' : 'text-gray-400'
            }`}
          >
            {storeStatus.text}
          </span>
        )
      ) : null}
      {open && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto"
        >
          {visibleResults.length === 0 && !query.trim() && (
            <p className="px-3 py-2 text-sm text-gray-400">No stores yet</p>
          )}
          {visibleResults.map(({ store, distance }, index) => (
            <button
              id={`${listboxId}-option-${store.id}`}
              key={store.id}
              type="button"
              role="option"
              aria-selected={index === highlightedIndex}
              ref={(el) => {
                if (el) {
                  optionRefs.current.set(store.id, el)
                } else {
                  optionRefs.current.delete(store.id)
                }
              }}
              onMouseDown={(e) => {
                e.preventDefault()
              }}
              onClick={() => {
                handleSelect(store)
              }}
              onMouseEnter={() => {
                setHighlightedIndex(index)
              }}
              className={`w-full px-3 py-2 text-sm transition-colors text-left ${
                index === highlightedIndex ? 'bg-indigo-100' : 'hover:bg-indigo-50'
              }`}
            >
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex items-center gap-2 text-left text-gray-900">
                  <span className="truncate">{store.name}</span>
                  {store.id === prioritizedStoreId ? (
                    <span className="inline-flex items-center rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-700 align-middle shrink-0">
                      Last used
                    </span>
                  ) : null}
                  {distance != null && distance <= GEO_THRESHOLD_METRES ? (
                    <span className="inline-flex items-center rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 align-middle shrink-0">
                      Nearby
                    </span>
                  ) : null}
                </span>
                {formatDistance(distance) ? (
                  <span className="ml-auto shrink-0 text-xs text-gray-400">{formatDistance(distance)}</span>
                ) : null}
              </span>
            </button>
          ))}

        </div>
      )}
    </div>
  )
}
