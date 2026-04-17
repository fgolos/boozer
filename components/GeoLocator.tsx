'use client'

import { useEffect } from 'react'
import { useGeo } from '@/lib/context/GeoContext'
import { haversineDistance, GEO_THRESHOLD_METRES } from '@/lib/geo'
import type { Store } from '@/lib/types'

type Props = {
  stores: Store[]
}

export default function GeoLocator({ stores }: Props) {
  const { setNearbyStore, setNearbyStores, setLoading } = useGeo()

  useEffect(() => {
    if (!('geolocation' in navigator) || !stores.length) {
      setNearbyStore(null)
      setNearbyStores([])
      return
    }

    setLoading(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords
        const nearby = stores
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
        setLoading(false)
      },
      () => {
        setNearbyStore(null)
        setNearbyStores([])
        setLoading(false)
      },
      { timeout: 5000, maximumAge: 60000 }
    )
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return null
}
