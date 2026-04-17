'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createStore } from '@/lib/actions/stores'
import type { Store } from '@/lib/types'
import { haversineDistance, GEO_THRESHOLD_METRES } from '@/lib/geo'

type Props = {
  stores: Store[]
}

export default function StoresList({ stores: initialStores }: Props) {
  const router = useRouter()
  const [stores, setStores] = useState(initialStores)
  const [newName, setNewName] = useState('')
  const [filterQuery, setFilterQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [locationState, setLocationState] = useState<'idle' | 'ready' | 'unavailable'>('idle')

  useEffect(() => {
    if (!('geolocation' in navigator)) {
      setLocationState('unavailable')
      return
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setLocationState('ready')
      },
      () => {
        setLocationState('unavailable')
      },
      { timeout: 5000, maximumAge: 60000 }
    )
  }, [])

  const normalizedQuery = filterQuery.trim().toLowerCase()
  const filteredStores = normalizedQuery
    ? stores.filter((store) => store.name.toLowerCase().includes(normalizedQuery))
    : stores

  const storesWithGeo = filteredStores.filter(
    (store) => store.geo_lat != null && store.geo_lng != null
  )
  const storesWithoutGeo = filteredStores
    .filter((store) => store.geo_lat == null || store.geo_lng == null)
    .sort((a, b) => a.name.localeCompare(b.name))

  const sortedWithDistance = userCoords
    ? storesWithGeo
        .map((store) => ({
          store,
          distance: haversineDistance(userCoords, {
            lat: store.geo_lat as number,
            lng: store.geo_lng as number,
          }),
        }))
        .sort((a, b) => a.distance - b.distance)
    : storesWithGeo
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((store) => ({ store, distance: null as number | null }))

  const formatDistance = (distanceMetres: number | null) => {
    if (distanceMetres == null) return 'distance unavailable'
    if (distanceMetres < 1000) return `${Math.round(distanceMetres)} m`
    if (distanceMetres < 10000) return `${(distanceMetres / 1000).toFixed(1)} km`
    return `${Math.round(distanceMetres / 1000)} km`
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    setAdding(true)
    setError(null)
    const result = await createStore(newName.trim())
    setAdding(false)
    if (result.success) {
      setStores((prev) => [...prev, result.data])
      setNewName('')
      router.push(`/stores/${result.data.id}?edit=location`)
    } else {
      setError(result.error)
    }
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-4 pb-8">
      <form onSubmit={handleAdd} className="flex gap-2 mb-5">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Add a store…"
          className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={adding || !newName.trim()}
          className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium disabled:opacity-50"
        >
          {adding ? '…' : 'Add'}
        </button>
      </form>

      <div className="mb-4">
        <input
          type="text"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Filter by store name…"
          className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {error && (
        <p className="text-sm text-red-600 mb-3">{error}</p>
      )}

      {stores.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No stores yet.</p>
      ) : filteredStores.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No stores match your filter.</p>
      ) : (
        <div className="space-y-5">
          <section>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                Nearby & Located
              </h2>
              <span className="text-xs text-gray-400">
                {sortedWithDistance.length}
              </span>
            </div>

            {sortedWithDistance.length === 0 ? (
              <p className="text-sm text-gray-400 bg-white border border-gray-200 rounded-xl px-4 py-3">
                No stores with geolocation.
              </p>
            ) : (
              <ul className="space-y-2">
                {sortedWithDistance.map(({ store, distance }) => (
                  <li key={store.id} className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-sm">
                    <Link
                      href={`/stores/${store.id}`}
                      className="flex-1 min-w-0"
                    >
                      <p className="text-sm text-gray-900 truncate">
                        <span className="font-medium hover:text-indigo-600">{store.name}</span>
                        <span className="text-xs text-gray-500 ml-2">{formatDistance(distance)}</span>
                        {distance != null && distance <= GEO_THRESHOLD_METRES && (
                          <span className="ml-2 inline-flex items-center rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 align-middle">
                            Nearby
                          </span>
                        )}
                      </p>
                    </Link>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${store.geo_lat},${store.geo_lng}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-lg ml-2 hover:opacity-70 transition-opacity"
                      aria-label={`Open ${store.name} in maps`}
                    >
                      📍
                    </a>
                  </li>
                ))}
              </ul>
            )}

            {locationState === 'unavailable' && sortedWithDistance.length > 0 && (
              <p className="text-xs text-gray-500 mt-2">
                Allow location access to sort by nearest distance.
              </p>
            )}
          </section>

          <section>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                No Geolocation
              </h2>
              <span className="text-xs text-gray-400">{storesWithoutGeo.length}</span>
            </div>

            {storesWithoutGeo.length === 0 ? (
              <p className="text-sm text-gray-400 bg-white border border-gray-200 rounded-xl px-4 py-3">
                All filtered stores have geolocation.
              </p>
            ) : (
              <ul className="space-y-2">
                {storesWithoutGeo.map((store) => (
                  <li key={store.id} className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-sm">
                    <Link
                      href={`/stores/${store.id}`}
                      className="flex-1 text-sm font-medium text-gray-900 hover:text-indigo-600"
                    >
                      {store.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
