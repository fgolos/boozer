'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { deleteItem, updateItem } from '@/lib/actions/items'
import ErrorAlert from '@/components/ErrorAlert'
import ItemForm from '@/components/ItemForm'
import type { Item } from '@/lib/types'
import { ROUTES } from '@/lib/routes'

type Props = {
  item: Item
  returnTo?: string | null
}

export default function ItemDetailHeader({ item: initialItem, returnTo = null }: Props) {
  const router = useRouter()
  const [item, setItem] = useState(initialItem)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setItem(initialItem)
  }, [initialItem])

  const handleDelete = async () => {
    if (!window.confirm(`Delete item "${item.name}"? This cannot be undone.`)) return
    setDeleteError(null)
    setDeleting(true)
    const result = await deleteItem(item.id)
    setDeleting(false)
    if (result.success) {
      router.push(ROUTES.items)
      return
    }
    setDeleteError(result.error)
  }

  return (
    <div className="space-y-3">
      <ItemForm
        initialValues={{
          name: item.name,
          category: item.category,
          manufacturer_url: item.manufacturer_url,
          diffords_url: item.diffords_url,
          updated_at: item.updated_at,
        }}
        submitLabel="Save changes"
        submittingLabel="Saving…"
        cancelHref={returnTo ?? ROUTES.items}
        onSubmit={async (values, expectedUpdatedAt) => {
          const result = await updateItem(item.id, {
            name: values.name,
            category: values.category,
            manufacturer_url: values.manufacturer_url,
            diffords_url: values.diffords_url,
          }, expectedUpdatedAt)
          if (result.success) {
            setItem(result.data)
            router.push(returnTo ?? ROUTES.items)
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
