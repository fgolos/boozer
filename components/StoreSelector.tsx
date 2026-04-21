'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { createStore } from '@/lib/actions/stores'
import ErrorAlert from '@/components/ErrorAlert'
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
  placeholder?: string
}

export default function StoreSelector({ value, onChange, placeholder = 'Search or create store…' }: Props) {
  const [query, setQuery] = useState(value?.name ?? '')
  const [results, setResults] = useState<RankedStore[]>([])
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [userCoords, setUserCoords] = useState<UserCoords | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const supabase = createClient()

  useEffect(() => {
    setQuery(value?.name ?? '')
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

  const handleSelect = (store: Store) => {
    onChange(store)
    setQuery(store.name)
    setOpen(false)
  }

  const handleCreate = async () => {
    if (!query.trim()) return
    setCreating(true)
    setError(null)
    const result = await createStore(query.trim())
    setCreating(false)
    if (result.success) {
      onChange(result.data)
      setOpen(false)
    } else {
      setError(result.error)
    }
  }

  const exactMatch = results.some(
    ({ store }) => store.name.toLowerCase() === query.trim().toLowerCase()
  )
  const visibleResults = results.slice(0, MAX_DROPDOWN_RESULTS)

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          if (!e.target.value) onChange(null)
        }}
        onFocus={handleFocus}
        placeholder={placeholder}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoComplete="off"
      />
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
          {query.trim() && !exactMatch && (
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); handleCreate() }}
              disabled={creating}
              className="w-full text-left px-3 py-2 text-sm text-indigo-600 hover:bg-indigo-50 border-t border-gray-100 transition-colors"
            >
              {creating ? 'Creating…' : `+ Create "${query.trim()}"`}
            </button>
          )}
          {error && (
            <div className="px-2 py-2 border-t border-gray-100">
              <ErrorAlert message={error} compact={true} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
