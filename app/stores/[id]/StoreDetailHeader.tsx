'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { updateStore, deleteStore } from '@/lib/actions/stores'
import ErrorAlert from '@/components/ErrorAlert'
import StoreForm from '@/components/StoreForm'
import type { Store } from '@/lib/types'
import { ROUTES } from '@/lib/routes'

type Props = {
  store: Store
  returnTo?: string | null
}

export default function StoreDetailHeader({ store: initialStore, returnTo = null }: Props) {
  const router = useRouter()
  const [store, setStore] = useState(initialStore)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStore(initialStore)
  }, [initialStore])

  const handleDelete = async () => {
    if (!window.confirm(`Delete store "${store.name}"? This cannot be undone.`)) return
    setDeleteError(null)
    setDeleting(true)
    const result = await deleteStore(store.id)
    setDeleting(false)
    if (result.success) {
      router.push(ROUTES.stores)
      return
    }
    setDeleteError(result.error)
  }

  return (
    <div className="space-y-3">
      <StoreForm
        initialValues={{
          name: store.name,
          geo_lat: store.geo_lat,
          geo_lng: store.geo_lng,
          updated_at: store.updated_at,
        }}
        submitLabel="Save changes"
        submittingLabel="Saving…"
        cancelHref={returnTo ?? ROUTES.stores}
        onSubmit={async (values, expectedUpdatedAt) => {
          const result = await updateStore(store.id, {
            name: values.name,
            geo_lat: values.geo_lat,
            geo_lng: values.geo_lng,
          }, expectedUpdatedAt)
          if (result.success) {
            setStore(result.data)
            router.push(returnTo ?? ROUTES.stores)
          }
          return result
        }}
        secondaryAction={{
          label: 'Delete',
          busyLabel: 'Deleting…',
          busy: deleting,
          onClick: handleDelete,
        }}
        sticky
      />

      {deleteError ? <ErrorAlert message={deleteError} compact={true} /> : null}
    </div>
  )
}
