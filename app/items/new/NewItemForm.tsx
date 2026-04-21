'use client'

import { useRouter } from 'next/navigation'
import ItemForm from '@/components/ItemForm'
import { createItem } from '@/lib/actions/items'
import { ROUTES } from '@/lib/routes'

export default function NewItemForm() {
  const router = useRouter()

  return (
    <ItemForm
      submitLabel="Create"
      submittingLabel="Creating…"
      onSubmit={(values) => createItem(values.name, values.category, values.default_volume_ml)}
      onSuccess={() => {
        router.push(ROUTES.items)
      }}
    />
  )
}
