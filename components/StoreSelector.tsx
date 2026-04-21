'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Store } from '@/lib/types'
import { haversineDistance } from '@/lib/geo'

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
}

export default function StoreSelector({ value, onChange, onNewName, placeholder = 'Search or add store…' }: Props) {
  const [query, setQuery] = useState(value?.name ?? '')
  const [results, setResults] = useState<RankedStore[]>([])
  const [open, setOpen] = useState(false)
  const [userCoords, setUserCoords] = useState<UserCoords | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const preserveQueryOnNextNullValue = useRef(false)
  const supabase = createClient()

  useEffect(() => {
    if (value) {
      setQuery(value.name)
      return
    }

    // When user edits a selected store into a new name, we clear selection in parent
    // but should keep the typed query in the input.
    if (preserveQueryOnNextNullValue.current) {
      preserveQueryOnNextNullValue.current = false
      return
    }

    setQuery('')
  }, [value])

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
      if (!userCoords) {
        return stores
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((store) => ({ store, distance: null }))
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

      return [...storesWithGeo, ...storesWithoutGeo]
    },
    [userCoords]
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
    const trimmed = query.trim()
    const isExact = results.some(({ store }) => store.name.toLowerCase() === trimmed.toLowerCase())
    if (trimmed && !isExact) {
      onNewName(trimmed)
    } else {
      onNewName(null)
    }
  }, [query, results, onNewName])

  const handleSelect = (store: Store) => {
    onChange(store)
    setQuery(store.name)
    onNewName?.(null)
    setOpen(false)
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

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={query}
        onChange={(e) => {
          const nextValue = e.target.value
          setQuery(nextValue)

          const selectedName = value?.name.trim().toLowerCase()
          const typedName = nextValue.trim().toLowerCase()
          // If user edits away from the selected store name, switch back to "new/typing" mode.
          if (value && typedName !== selectedName) {
            preserveQueryOnNextNullValue.current = true
            onChange(null)
          }
        }}
        onFocus={handleFocus}
        placeholder={placeholder}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-24 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoComplete="off"
      />
      {storeStatus ? (
        <span
          className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs truncate max-w-[45%] ${
            storeStatus.tone === 'new' ? 'text-amber-600' : 'text-gray-400'
          }`}
        >
          {storeStatus.text}
        </span>
      ) : null}
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
          {visibleResults.length === 0 && !query.trim() && (
            <p className="px-3 py-2 text-sm text-gray-400">No stores yet</p>
          )}
          {visibleResults.map(({ store, distance }) => (
            <button
              key={store.id}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); handleSelect(store) }}
              className="w-full px-3 py-2 text-sm hover:bg-indigo-50 transition-colors"
            >
              <span className="flex items-center gap-2">
                <span className="truncate text-left text-gray-900">{store.name}</span>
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
