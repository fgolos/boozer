'use client'

import { useEffect, useState } from 'react'
import { CatalogSearch, CatalogSections, useCatalogFilter } from '@/components/Catalog'
import { Badge } from '@/components/ui/Badge'
import { ListGroup, ListRow, PageContainer } from '@/components/ui/Surfaces'
import { EmptyState, Notice } from '@/components/ui/States'
import { formatDistance, formatPurchaseCount } from '@/lib/format'
import type { Store } from '@/lib/types'
import { haversineDistance, GEO_THRESHOLD_METRES } from '@/lib/geo'
import { ROUTES, route } from '@/lib/routes'

type StoreWithCount = Store & {
  purchase_count: number
}

type Props = {
  stores: StoreWithCount[]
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

export default function StoresList({ stores: initialStores }: Props) {
  const stores = initialStores
  const { filterQuery, setFilterQuery, returnTo } = useCatalogFilter(ROUTES.stores)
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

  const combinedStores: Array<{ store: StoreWithCount; distance: number | null; hasGeo: boolean }> = [
    ...sortedWithDistance.map(({ store, distance }) => ({ store, distance, hasGeo: true })),
    ...storesWithoutGeo.map((store) => ({ store, distance: null, hasGeo: false })),
  ]

  return (
    <PageContainer size="list" className="space-y-3">
      <CatalogSections section={ROUTES.stores} returnTo={returnTo} />
      {showSearch && (
        <CatalogSearch
          label="Search stores by name"
          query={filterQuery}
          onChange={setFilterQuery}
          placeholder="Search stores"
        />
      )}

      {stores.length === 0 ? (
        <EmptyState title="No stores yet." />
      ) : filteredStores.length === 0 ? (
        <EmptyState title="No stores match your filter." description="Try another store name." />
      ) : (
        <div className="space-y-3">
          <p className="wrap-anywhere text-xs font-medium text-ink-muted" aria-live="polite">
            {hasQuery ? `${combinedStores.length} of ${stores.length} stores match “${filterQuery}”` : `${stores.length} stores`}
            {userCoords && storesWithGeo.length > 0 && ' · nearest first'}
          </p>
          {locationState === 'idle' && storesWithGeo.length > 0 && (
            <Notice role="status">Finding your location to sort by distance…</Notice>
          )}
          <ListGroup>
            {combinedStores.map(({ store, distance, hasGeo }) => (
              <ListRow
                key={store.id}
                href={route.storeDetail(store.id, returnTo)}
                title={store.name}
                subtitle={<>{formatPurchaseCount(store.purchase_count)}{distance != null && distance <= GEO_THRESHOLD_METRES && (
                  <Badge tone="success" className="ml-2">Nearby</Badge>
                )}</>}
                action={hasGeo ? {
                  href: `https://www.google.com/maps/search/?api=1&query=${store.geo_lat},${store.geo_lng}`,
                  label: `Open ${store.name} in maps${distance == null ? '' : ` (${formatDistance(distance)})`}`,
                  text: distance == null ? 'Map' : formatDistance(distance),
                } : undefined}
              />
            ))}
          </ListGroup>

          {locationState === 'unavailable' && storesWithGeo.length > 0 && (
            <Notice role="status">Allow location access to sort by nearest distance.</Notice>
          )}
        </div>
      )}
    </PageContainer>
  )
}
