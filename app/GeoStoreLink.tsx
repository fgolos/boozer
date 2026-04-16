'use client'

import Link from 'next/link'
import { useGeo } from '@/lib/context/GeoContext'

export default function GeoStoreLink() {
  const { nearbyStore, loading } = useGeo()

  if (loading) {
    return (
      <p className="text-xs text-gray-400 flex items-center gap-1">
        <span className="animate-pulse">📍</span> Detecting location…
      </p>
    )
  }

  if (!nearbyStore) return null

  return (
    <Link
      href={`/stores/${nearbyStore.id}`}
      className="flex items-center gap-2 text-sm text-indigo-700 bg-indigo-50 rounded-xl px-3 py-2 hover:bg-indigo-100 transition-colors"
    >
      <span>📍</span>
      <span>
        You&apos;re near: <strong>{nearbyStore.name}</strong> →
      </span>
    </Link>
  )
}
