'use client'

import Link from 'next/link'
import SectionHeader from '@/components/SectionHeader'
import { useGeo } from '@/lib/context/GeoContext'
import { route } from '@/lib/routes'

function formatDistance(distanceMetres: number): string {
  if (distanceMetres < 1000) return `${Math.round(distanceMetres)} m`
  if (distanceMetres < 10000) return `${(distanceMetres / 1000).toFixed(1)} km`
  return `${Math.round(distanceMetres / 1000)} km`
}

export default function GeoStoreLink() {
  const { nearbyStores, loading, keepNearbyWhileRefreshing } = useGeo()
  const hasNearbyStores = nearbyStores.length > 0
  const shouldShowNearbyStores = hasNearbyStores && (!loading || keepNearbyWhileRefreshing)

  if (!shouldShowNearbyStores) return null

  return (
    <section className="bg-white border border-gray-200 rounded-xl px-3 py-2 shadow-sm">
      <div className="mb-1.5">
        <SectionHeader
          title="Nearby Stores"
          count={nearbyStores.length}
        />
      </div>
      <ul className="space-y-1">
        {nearbyStores.map(({ store, distanceMetres }) => (
          <li key={store.id} className="flex items-center justify-between gap-2">
            <Link
              href={route.storeDetail(store.id)}
              className="text-sm text-gray-700 truncate hover:underline"
            >
              {store.name}
            </Link>
            {store.geo_lat != null && store.geo_lng != null ? (
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${store.geo_lat},${store.geo_lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-gray-400 whitespace-nowrap hover:underline hover:text-gray-600 shrink-0"
              >
                {formatDistance(distanceMetres)}
              </a>
            ) : (
              <span className="text-xs text-gray-400 whitespace-nowrap shrink-0">{formatDistance(distanceMetres)}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
