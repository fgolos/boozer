'use client'

import { useRouter } from 'next/navigation'
import ItemForm from '@/components/ItemForm'
import { createItem } from '@/lib/actions/items'
import { ROUTES } from '@/lib/routes'

type Props = {
  returnTo?: string | null
}

export default function NewItemForm({ returnTo = null }: Props) {
  const router = useRouter()

  return (
    <ItemForm
      submitLabel="Create"
      submittingLabel="Creating…"
      cancelHref={returnTo ?? ROUTES.items}
      onSubmit={(values) => createItem(values.name, values.category, { manufacturer_url: values.manufacturer_url, diffords_url: values.diffords_url })}
      onSuccess={() => {
        router.push(returnTo ?? ROUTES.items)
      }}
      sticky
    />
  )
}
