'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Store } from '@/lib/types'

type GeoState = {
  nearbyStore: Store | null
  setNearbyStore: (store: Store | null) => void
}

const GeoContext = createContext<GeoState>({
  nearbyStore: null,
  setNearbyStore: () => {},
})

/** Remembers the store detected near the user, so a new purchase starts with it selected. */
export function GeoProvider({ children }: { children: ReactNode }) {
  const [nearbyStore, setNearbyStore] = useState<Store | null>(null)
  return <GeoContext.Provider value={{ nearbyStore, setNearbyStore }}>{children}</GeoContext.Provider>
}

export function useGeo() {
  return useContext(GeoContext)
}
