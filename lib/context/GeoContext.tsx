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
  lastUpdatedAt: number
  keepNearbyWhileRefreshing: boolean
  setNearbyStore: (store: Store | null) => void
  setNearbyStores: (stores: NearbyStoreMatch[]) => void
  setLoading: (v: boolean) => void
  setLastUpdatedAt: (timestamp: number) => void
  setKeepNearbyWhileRefreshing: (v: boolean) => void
}

const GeoContext = createContext<GeoState>({
  nearbyStore: null,
  nearbyStores: [],
  loading: false,
  lastUpdatedAt: 0,
  keepNearbyWhileRefreshing: false,
  setNearbyStore: () => {},
  setNearbyStores: () => {},
  setLoading: () => {},
  setLastUpdatedAt: () => {},
  setKeepNearbyWhileRefreshing: () => {},
})

export function GeoProvider({ children }: { children: ReactNode }) {
  const [nearbyStore, setNearbyStoreState] = useState<Store | null>(null)
  const [nearbyStores, setNearbyStoresState] = useState<NearbyStoreMatch[]>([])
  const [loading, setLoadingState] = useState(false)
  const [lastUpdatedAt, setLastUpdatedAtState] = useState(0)
  const [keepNearbyWhileRefreshing, setKeepNearbyWhileRefreshingState] = useState(false)

  const setNearbyStore = useCallback((store: Store | null) => {
    setNearbyStoreState(store)
  }, [])

  const setNearbyStores = useCallback((stores: NearbyStoreMatch[]) => {
    setNearbyStoresState(stores)
  }, [])

  const setLoading = useCallback((v: boolean) => {
    setLoadingState(v)
  }, [])

  const setLastUpdatedAt = useCallback((timestamp: number) => {
    setLastUpdatedAtState(timestamp)
  }, [])

  const setKeepNearbyWhileRefreshing = useCallback((v: boolean) => {
    setKeepNearbyWhileRefreshingState(v)
  }, [])

  return (
    <GeoContext.Provider
      value={{
        nearbyStore,
        nearbyStores,
        loading,
        lastUpdatedAt,
        keepNearbyWhileRefreshing,
        setNearbyStore,
        setNearbyStores,
        setLoading,
        setLastUpdatedAt,
        setKeepNearbyWhileRefreshing,
      }}
    >
      {children}
    </GeoContext.Provider>
  )
}

export function useGeo() {
  return useContext(GeoContext)
}
