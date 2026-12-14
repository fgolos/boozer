'use client'

import { useEffect, useRef } from 'react'
import { useGeo } from '@/lib/context/GeoContext'
import { haversineDistance, GEO_THRESHOLD_METRES } from '@/lib/geo'
import type { Store } from '@/lib/types'

type Props = {
  stores: Store[]
}

export default function GeoLocator({ stores }: Props) {
  const storesRef = useRef(stores)
  const positionRef = useRef<{ lat: number; lng: number } | null>(null)
  const hasStores = stores.length > 0
  const {
    nearbyStores,
    lastUpdatedAt,
    setNearbyStore,
    setNearbyStores,
    setLoading,
    setLastUpdatedAt,
    setKeepNearbyWhileRefreshing,
  } = useGeo()

  useEffect(() => {
    storesRef.current = stores
    const position = positionRef.current
    if (!position) return
    const nearby = stores
      .filter((store) => store.geo_lat != null && store.geo_lng != null)
      .map((store) => ({
        store,
        distanceMetres: haversineDistance(position, { lat: store.geo_lat!, lng: store.geo_lng! }),
      }))
      .filter(({ distanceMetres }) => distanceMetres <= GEO_THRESHOLD_METRES)
      .sort((a, b) => a.distanceMetres - b.distanceMetres)
    setNearbyStores(nearby)
    setNearbyStore(nearby[0]?.store ?? null)
  }, [stores, setNearbyStore, setNearbyStores])

  useEffect(() => {
    let cancelled = false
    if (!('geolocation' in navigator) || !hasStores) {
      setNearbyStore(null)
      setNearbyStores([])
      setLastUpdatedAt(Date.now())
      setKeepNearbyWhileRefreshing(false)
      setLoading(false)
      return
    }

    const hasNearbyStores = nearbyStores.length > 0
    const isFreshSnapshot = lastUpdatedAt > 0 && Date.now() - lastUpdatedAt <= 60_000
    setKeepNearbyWhileRefreshing(hasNearbyStores && isFreshSnapshot)
    setLoading(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (cancelled) return
        const { latitude, longitude } = pos.coords
        positionRef.current = { lat: latitude, lng: longitude }
        const nearby = storesRef.current
          .filter((store) => store.geo_lat != null && store.geo_lng != null)
          .map((store) => ({
            store,
            distanceMetres: haversineDistance(
              { lat: latitude, lng: longitude },
              { lat: store.geo_lat as number, lng: store.geo_lng as number }
            ),
          }))
          .filter(({ distanceMetres }) => distanceMetres <= GEO_THRESHOLD_METRES)
          .sort((a, b) => a.distanceMetres - b.distanceMetres)

        setNearbyStores(nearby)
        setNearbyStore(nearby[0]?.store ?? null)
        setLastUpdatedAt(Date.now())
        setKeepNearbyWhileRefreshing(false)
        setLoading(false)
      },
      () => {
        if (cancelled) return
        setNearbyStore(null)
        setNearbyStores([])
        setLastUpdatedAt(Date.now())
        setKeepNearbyWhileRefreshing(false)
        setLoading(false)
      },
      { timeout: 5000, maximumAge: 60000 }
    )
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasStores])

  return null
}
