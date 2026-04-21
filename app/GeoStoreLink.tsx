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
  const { nearbyStores, loading } = useGeo()

  if (loading) {
    return (
      <p className="text-xs text-gray-400 flex items-center gap-1">
        <span className="animate-pulse">📍</span> Detecting location…
      </p>
    )
  }

  if (nearbyStores.length === 0) return null

  return (
    <section className="bg-indigo-50 border border-indigo-100 rounded-xl px-3 py-2">
      <div className="mb-1.5">
        <SectionHeader
          title="📍 Nearby Stores"
          count={nearbyStores.length}
          variant="secondary"
          tone="indigo"
        />
      </div>
      <ul className="space-y-1">
        {nearbyStores.map(({ store, distanceMetres }) => (
          <li key={store.id}>
            <Link
              href={route.storeDetail(store.id)}
              className="flex items-center justify-between gap-2 text-sm text-indigo-800 hover:text-indigo-900"
            >
              <span className="truncate">{store.name}</span>
              <span className="text-xs text-indigo-600 whitespace-nowrap">{formatDistance(distanceMetres)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
