'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { deleteItem, updateItem } from '@/lib/actions/items'
import ErrorAlert from '@/components/ErrorAlert'
import ItemForm from '@/components/ItemForm'
import type { Item } from '@/lib/types'
import { ROUTES } from '@/lib/routes'

type Props = {
  item: Item
}

export default function ItemDetailHeader({ item: initialItem }: Props) {
  const router = useRouter()
  const [item, setItem] = useState(initialItem)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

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
          default_volume_ml: item.default_volume_ml,
        }}
        submitLabel="Save changes"
        submittingLabel="Saving…"
        onSubmit={async (values) => {
          const result = await updateItem(item.id, {
            name: values.name,
            category: values.category,
            default_volume_ml: values.default_volume_ml,
          })
          if (result.success) setItem(result.data)
          return result
        }}
        secondaryAction={{
          label: 'Delete',
          busyLabel: 'Deleting…',
          busy: deleting,
          onClick: handleDelete,
        }}
      />

      {deleteError ? <ErrorAlert message={deleteError} compact={true} /> : null}
    </div>
  )
}
