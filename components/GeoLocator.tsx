'use client'

import { useEffect } from 'react'
import { useGeo } from '@/lib/context/GeoContext'
import { haversineDistance, GEO_THRESHOLD_METRES } from '@/lib/geo'
import type { Store } from '@/lib/types'

type Props = {
  stores: Store[]
}

export default function GeoLocator({ stores }: Props) {
  const { setNearbyStore, setLoading } = useGeo()

  useEffect(() => {
    if (!('geolocation' in navigator)) return
    if (!stores.length) return

    setLoading(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords
        let closest: Store | null = null
        let minDist = Infinity

        for (const store of stores) {
          if (store.geo_lat == null || store.geo_lng == null) continue
          const dist = haversineDistance(
            { lat: latitude, lng: longitude },
            { lat: store.geo_lat, lng: store.geo_lng }
          )
          if (dist < minDist) {
            minDist = dist
            closest = store
          }
        }

        if (closest && minDist <= GEO_THRESHOLD_METRES) {
          setNearbyStore(closest)
        } else {
          setNearbyStore(null)
        }
        setLoading(false)
      },
      () => {
        setLoading(false)
      },
      { timeout: 5000, maximumAge: 60000 }
    )
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return null
}
