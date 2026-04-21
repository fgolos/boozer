'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createStore, parseGoogleMapsUrl } from '@/lib/actions/stores'
import ErrorAlert from '@/components/ErrorAlert'
import SectionHeader from '@/components/SectionHeader'
import type { Store } from '@/lib/types'
import { haversineDistance, GEO_THRESHOLD_METRES } from '@/lib/geo'

type StoreWithCount = Store & {
  purchase_count: number
}

type Props = {
  stores: StoreWithCount[]
}

export default function StoresList({ stores: initialStores }: Props) {
  const router = useRouter()
  const [stores, setStores] = useState(initialStores)
  const [newName, setNewName] = useState('')
  const [filterQuery, setFilterQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newMapsUrl, setNewMapsUrl] = useState('')
  const [newLat, setNewLat] = useState('')
  const [newLng, setNewLng] = useState('')
  const [locationError, setLocationError] = useState<string | null>(null)
  const [extracting, setExtracting] = useState(false)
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

  const handleExtractFromUrl = async () => {
    setLocationError(null)
    if (!newMapsUrl.trim()) {
      setLocationError('Paste a Google Maps URL first')
      return
    }
    setExtracting(true)
    const result = await parseGoogleMapsUrl(newMapsUrl)
    setExtracting(false)
    if (!result.success) {
      setLocationError(result.error)
      return
    }
    setNewLat(String(result.data.geo_lat))
    setNewLng(String(result.data.geo_lng))
    setNewMapsUrl(result.data.resolved_url)
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) {
      setError('Store name is required.')
      return
    }
    setAdding(true)
    setError(null)
    setLocationError(null)

    let geo_lat: number | null = null
    let geo_lng: number | null = null

    if (newLat.trim() || newLng.trim()) {
      const lat = Number(newLat.trim())
      const lng = Number(newLng.trim())
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        setLocationError('Latitude must be a valid number between -90 and 90')
        setAdding(false)
        return
      }
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        setLocationError('Longitude must be a valid number between -180 and 180')
        setAdding(false)
        return
      }
      geo_lat = lat
      geo_lng = lng
    }

    const result = await createStore(newName.trim(), geo_lat, geo_lng)
    setAdding(false)
    if (result.success) {
      setStores((prev) => [...prev, { ...result.data, purchase_count: 0 }])
      setNewName('')
      setNewLat('')
      setNewLng('')
      setNewMapsUrl('')
      // Only redirect to location editor if no coords were provided
      if (geo_lat === null) {
        router.push(`/stores/${result.data.id}?edit=location`)
      }
    } else {
      setError(result.error)
    }
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-4 pb-8">
      <div className="mb-5 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3">
        <form onSubmit={handleAdd} noValidate className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Store name…"
              className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={adding || !newName.trim()}
              className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium disabled:opacity-50"
            >
              {adding ? '…' : 'Add'}
            </button>
          </div>

          <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3">
            <p className="text-xs text-gray-500">Location <span className="font-normal">(optional)</span></p>
            <div className="flex gap-2">
              <input
                type="text"
                value={newMapsUrl}
                onChange={(e) => setNewMapsUrl(e.target.value)}
                placeholder="Paste maps link and click Extract"
                className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <button
                type="button"
                onClick={handleExtractFromUrl}
                disabled={extracting || !newMapsUrl.trim()}
                className="px-3 py-2 bg-gray-200 text-gray-700 rounded-xl text-sm font-medium hover:bg-gray-300 disabled:opacity-50 shrink-0"
              >
                {extracting ? '…' : 'Extract'}
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newLat}
                onChange={(e) => setNewLat(e.target.value)}
                placeholder="e.g. 53.3498"
                className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <input
                type="text"
                value={newLng}
                onChange={(e) => setNewLng(e.target.value)}
                placeholder="e.g. -6.2603"
                className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {locationError && (
              <ErrorAlert message={locationError} compact={true} />
            )}
          </div>
        </form>
      </div>

      <div className="mb-5 rounded-xl border border-gray-200 bg-white p-3">
        <input
          type="text"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Search stores by name…"
          className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {error && (
        <ErrorAlert message={error} className="mb-3" />
      )}

      {stores.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No stores yet.</p>
      ) : filteredStores.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No stores match your filter.</p>
      ) : (
        <div className="space-y-5">
          <section>
            <div className="mb-2">
              <SectionHeader
                title="Nearby Stores"
                count={sortedWithDistance.length}
              />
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
                      <p className="text-sm text-gray-900 truncate flex items-center gap-2">
                        <span className="font-medium hover:text-indigo-600 truncate">{store.name}</span>
                        <span
                          className="inline-flex items-center justify-center rounded-full bg-gray-100 text-gray-700 text-[11px] font-semibold px-2 py-0.5 shrink-0"
                          title={`${store.purchase_count} purchase${store.purchase_count === 1 ? '' : 's'}`}
                        >
                          {store.purchase_count}
                        </span>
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
                      className="ml-2 inline-flex items-center gap-1 text-xs text-gray-500 hover:text-indigo-600 transition-colors shrink-0"
                      aria-label={`Open ${store.name} in maps`}
                    >
                      <span>{formatDistance(distance)}</span>
                      <span className="text-lg leading-none">📍</span>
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
            <div className="mb-2">
              <SectionHeader
                title="Stores Without Geolocation"
                count={storesWithoutGeo.length}
              />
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
                      className="flex-1 min-w-0 text-sm text-gray-900 hover:text-indigo-600"
                    >
                      <p className="flex items-center gap-2">
                        <span className="font-medium truncate">{store.name}</span>
                        <span
                          className="inline-flex items-center justify-center rounded-full bg-gray-100 text-gray-700 text-[11px] font-semibold px-2 py-0.5 shrink-0"
                          title={`${store.purchase_count} purchase${store.purchase_count === 1 ? '' : 's'}`}
                        >
                          {store.purchase_count}
                        </span>
                      </p>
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
