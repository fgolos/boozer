'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import SpendSummary from '@/components/SpendSummary'
import SectionHeader from '@/components/SectionHeader'
import type { SpendPurchase, Store } from '@/lib/types'
import { haversineDistance, GEO_THRESHOLD_METRES } from '@/lib/geo'
import { route } from '@/lib/routes'

type StoreWithCount = Store & {
  purchase_count: number
}

type Props = {
  stores: StoreWithCount[]
  purchases: Array<SpendPurchase & { store_id: string | null }>
}

type GeoResolution =
  | { state: 'ready'; coords: { lat: number; lng: number } }
  | { state: 'unavailable' }

let geoResolutionCache: GeoResolution | null = null
let geoResolutionInFlight: Promise<GeoResolution> | null = null

function resolveGeolocationOnce(): Promise<GeoResolution> {
  if (geoResolutionCache) return Promise.resolve(geoResolutionCache)
  if (geoResolutionInFlight) return geoResolutionInFlight

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    geoResolutionCache = { state: 'unavailable' }
    return Promise.resolve(geoResolutionCache)
  }

  geoResolutionInFlight = new Promise<GeoResolution>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const result: GeoResolution = {
          state: 'ready',
          coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
        }
        geoResolutionCache = result
        geoResolutionInFlight = null
        resolve(result)
      },
      () => {
        const result: GeoResolution = { state: 'unavailable' }
        geoResolutionCache = result
        geoResolutionInFlight = null
        resolve(result)
      },
      { timeout: 5000, maximumAge: 60000 }
    )
  })

  return geoResolutionInFlight
}

export default function StoresList({ stores: initialStores, purchases }: Props) {
  const stores = initialStores
  const [filterQuery, setFilterQuery] = useState('')
  const [geoResolution, setGeoResolution] = useState<GeoResolution | null>(() => geoResolutionCache)

  useEffect(() => {
    let cancelled = false
    resolveGeolocationOnce().then((result) => {
      if (!cancelled) {
        setGeoResolution((prev) => prev ?? result)
      }
    })

    return () => {
      cancelled = true
    }
  }, [])

  const userCoords = geoResolution?.state === 'ready' ? geoResolution.coords : null
  const locationState: 'idle' | 'ready' | 'unavailable' = geoResolution?.state ?? 'idle'

  const normalizedQuery = filterQuery.trim().toLowerCase()
  const hasQuery = normalizedQuery.length > 0
  const showSearch = hasQuery || stores.length > 0
  const filteredStores = normalizedQuery
    ? stores.filter((store) => store.name.toLowerCase().includes(normalizedQuery))
    : stores
  const filteredStoreIds = new Set(filteredStores.map((store) => store.id))
  const filteredPurchases = purchases.filter(
    (purchase) => purchase.store_id != null && filteredStoreIds.has(purchase.store_id)
  )
  const geolocationResolved = locationState !== 'idle'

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

  return (
    <div className="max-w-lg mx-auto px-4 pt-4 pb-8">
      {showSearch && (
        <div className="relative mb-3">
          <input
            type="search"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder="Search stores by name…"
            className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white shadow-sm"
          />
        </div>
      )}

      <SpendSummary purchases={filteredPurchases} className="mt-0 mb-3" />

      {stores.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No stores yet.</p>
      ) : !geolocationResolved ? null : filteredStores.length === 0 ? (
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
              <p className="text-sm text-gray-400 bg-white border border-gray-200 rounded-xl px-3 py-2">
                No stores with geolocation.
              </p>
            ) : (
              <ul className="space-y-2">
                {sortedWithDistance.map(({ store, distance }) => (
                  <li key={store.id} className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-3 py-2 shadow-sm">
                    <Link
                      href={route.storeDetail(store.id)}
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
                      className="ml-2 inline-flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 hover:underline shrink-0"
                      aria-label={`Open ${store.name} in maps`}
                    >
                      <span>{formatDistance(distance)}</span>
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
              <p className="text-sm text-gray-400 bg-white border border-gray-200 rounded-xl px-3 py-2">
                All filtered stores have geolocation.
              </p>
            ) : (
              <ul className="space-y-2">
                {storesWithoutGeo.map((store) => (
                  <li key={store.id} className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-3 py-2 shadow-sm">
                    <Link
                      href={route.storeDetail(store.id)}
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
