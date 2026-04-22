'use client'

import { useRouter } from 'next/navigation'
import StoreForm from '@/components/StoreForm'
import { createStore } from '@/lib/actions/stores'
import { ROUTES } from '@/lib/routes'

export default function NewStoreForm() {
  const router = useRouter()

  return (
    <StoreForm
      submitLabel="Create"
      submittingLabel="Creating…"
      onSubmit={(values) => createStore(values.name, values.geo_lat, values.geo_lng)}
      onSuccess={() => {
        router.push(ROUTES.stores)
      }}
      showSavedMessage={false}
    />
  )
}
