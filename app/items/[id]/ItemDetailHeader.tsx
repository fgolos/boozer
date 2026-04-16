'use client'

import { useState } from 'react'
import { updateItem } from '@/lib/actions/items'
import InlineEditor from '@/components/InlineEditor'
import type { Item } from '@/lib/types'

type Props = {
  item: Item
}

export default function ItemDetailHeader({ item: initialItem }: Props) {
  const [item, setItem] = useState(initialItem)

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
      <InlineEditor
        label="Category"
        initialValue={item.category ?? ''}
        placeholder="e.g. Whiskey, Wine, Beer"
        onSave={async (category) => {
          const result = await updateItem(item.id, { category: category || null })
          if (result.success) setItem(result.data)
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
    </div>
  )
}
