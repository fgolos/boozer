'use client'

import { useRouter } from 'next/navigation'
import StoreForm from '@/components/StoreForm'
import { createStore } from '@/lib/actions/stores'
import { ROUTES } from '@/lib/routes'

type Props = {
  returnTo?: string | null
}

export default function NewStoreForm({ returnTo = null }: Props) {
  const router = useRouter()

  return (
    <StoreForm
      submitLabel="Create"
      submittingLabel="Creating…"
      cancelHref={returnTo ?? ROUTES.stores}
      onSubmit={(values) => createStore(values.name, values.geo_lat, values.geo_lng)}
      onSuccess={() => {
        router.push(returnTo ?? ROUTES.stores)
      }}
      sticky
    />
  )
}
