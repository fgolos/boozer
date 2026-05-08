'use client'

import { useState, useEffect, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Store } from '@/lib/types'
import { GEO_THRESHOLD_METRES, haversineDistance } from '@/lib/geo'
import { route } from '@/lib/routes'
import TypeaheadInput from './TypeaheadInput'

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
  const [userCoords, setUserCoords] = useState<UserCoords | null>(null)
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

  const visibleResults = results.slice(0, MAX_DROPDOWN_RESULTS)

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

  return (
    <TypeaheadInput
      value={query}
      onChange={(text) => {
        setDraftQuery(text)
        // If user edits away from the selected store name, switch back to "new/typing" mode.
        if (value && text.trim().toLowerCase() !== value.name.trim().toLowerCase()) {
          onChange(null)
        }
      }}
      placeholder={placeholder}
      inputClassName="pr-24"
      options={visibleResults}
      getOptionKey={({ store }) => store.id}
      renderOption={({ store, distance }) => (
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
      )}
      onSelect={({ store }) => {
        onChange(store)
        setDraftQuery('')
        onNewName?.(null)
      }}
      onSearch={search}
      emptyContent={
        visibleResults.length === 0 && !query.trim() ? (
          <p className="px-3 py-2 text-sm text-gray-400">No stores yet</p>
        ) : undefined
      }
      statusText={storeStatus?.text ?? null}
      statusTone={storeStatus?.tone ?? 'muted'}
      statusLink={storeStatus?.tone === 'muted' && value ? route.storeDetail(value.id) : null}
    />
  )
}
