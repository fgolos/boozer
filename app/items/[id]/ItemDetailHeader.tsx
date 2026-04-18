'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { deleteItem, updateItem } from '@/lib/actions/items'
import ErrorAlert from '@/components/ErrorAlert'
import InlineEditor from '@/components/InlineEditor'
import ItemCategoryEditor from './ItemCategoryEditor'
import type { Item } from '@/lib/types'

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
      router.push('/items')
      return
    }
    setDeleteError(result.error)
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm space-y-3">
      <InlineEditor
        label="Item name"
        initialValue={item.name}
        onSave={async (name) => {
          const result = await updateItem(item.id, { name })
          if (result.success) setItem(result.data)
        }}
      />
      <ItemCategoryEditor
        initialValue={item.category ?? ''}
        onSave={async (category) => {
          const result = await updateItem(item.id, { category: category || null })
          if (!result.success) throw new Error(result.error)
          setItem(result.data)
        }}
      />
      <InlineEditor
        label="Default volume (mL)"
        initialValue={item.default_volume_ml != null ? String(item.default_volume_ml) : ''}
        placeholder="e.g. 700"
        onSave={async (val) => {
          const result = await updateItem(item.id, {
            default_volume_ml: val ? parseInt(val) : null,
          })
          if (result.success) setItem(result.data)
        }}
      />

      <div className="pt-4 border-t border-gray-200">
        <button
          type="button"
          onClick={handleDelete}
          disabled={deleting}
          className="w-full px-4 py-2 bg-red-50 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100 disabled:opacity-50 transition-colors"
        >
          {deleting ? 'Deleting…' : 'Delete item'}
        </button>
        {deleteError ? (
          <ErrorAlert message={deleteError} compact={true} className="mt-2" />
        ) : null}
      </div>
    </div>
  )
}
