'use client'

import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
} from 'react'
import type { Store } from '@/lib/types'

type GeoState = {
  nearbyStore: Store | null
  loading: boolean
  setNearbyStore: (store: Store | null) => void
  setLoading: (v: boolean) => void
}

const GeoContext = createContext<GeoState>({
  nearbyStore: null,
  loading: false,
  setNearbyStore: () => {},
  setLoading: () => {},
})

export function GeoProvider({ children }: { children: ReactNode }) {
  const [nearbyStore, setNearbyStoreState] = useState<Store | null>(null)
  const [loading, setLoadingState] = useState(false)

  const setNearbyStore = useCallback((store: Store | null) => {
    setNearbyStoreState(store)
  }, [])

  const setLoading = useCallback((v: boolean) => {
    setLoadingState(v)
  }, [])

  return (
    <GeoContext.Provider value={{ nearbyStore, loading, setNearbyStore, setLoading }}>
      {children}
    </GeoContext.Provider>
  )
}

export function useGeo() {
  return useContext(GeoContext)
}
