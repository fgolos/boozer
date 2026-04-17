'use client'

import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
} from 'react'
import type { Store } from '@/lib/types'

export type NearbyStoreMatch = {
  store: Store
  distanceMetres: number
}

type GeoState = {
  nearbyStore: Store | null
  nearbyStores: NearbyStoreMatch[]
  loading: boolean
  setNearbyStore: (store: Store | null) => void
  setNearbyStores: (stores: NearbyStoreMatch[]) => void
  setLoading: (v: boolean) => void
}

const GeoContext = createContext<GeoState>({
  nearbyStore: null,
  nearbyStores: [],
  loading: false,
  setNearbyStore: () => {},
  setNearbyStores: () => {},
  setLoading: () => {},
})

export function GeoProvider({ children }: { children: ReactNode }) {
  const [nearbyStore, setNearbyStoreState] = useState<Store | null>(null)
  const [nearbyStores, setNearbyStoresState] = useState<NearbyStoreMatch[]>([])
  const [loading, setLoadingState] = useState(false)

  const setNearbyStore = useCallback((store: Store | null) => {
    setNearbyStoreState(store)
  }, [])

  const setNearbyStores = useCallback((stores: NearbyStoreMatch[]) => {
    setNearbyStoresState(stores)
  }, [])

  const setLoading = useCallback((v: boolean) => {
    setLoadingState(v)
  }, [])

  return (
    <GeoContext.Provider
      value={{ nearbyStore, nearbyStores, loading, setNearbyStore, setNearbyStores, setLoading }}
    >
      {children}
    </GeoContext.Provider>
  )
}

export function useGeo() {
  return useContext(GeoContext)
}
