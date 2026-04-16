'use client'

import { useState } from 'react'
import { updateStore } from '@/lib/actions/stores'
import InlineEditor from '@/components/InlineEditor'
import type { Store } from '@/lib/types'

type Props = {
  store: Store
}

export default function StoreDetailHeader({ store: initialStore }: Props) {
  const [store, setStore] = useState(initialStore)

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
      <InlineEditor
        label="Store name"
        initialValue={store.name}
        onSave={async (name) => {
          const result = await updateStore(store.id, { name })
          if (result.success) setStore(result.data)
        }}
      />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <InlineEditor
          label="Latitude"
          initialValue={store.geo_lat != null ? String(store.geo_lat) : ''}
          placeholder="e.g. 53.3498"
          onSave={async (val) => {
            const result = await updateStore(store.id, {
              geo_lat: val ? parseFloat(val) : null,
            })
            if (result.success) setStore(result.data)
          }}
        />
        <InlineEditor
          label="Longitude"
          initialValue={store.geo_lng != null ? String(store.geo_lng) : ''}
          placeholder="e.g. -6.2603"
          onSave={async (val) => {
            const result = await updateStore(store.id, {
              geo_lng: val ? parseFloat(val) : null,
            })
            if (result.success) setStore(result.data)
          }}
        />
      </div>
    </div>
  )
}
