'use client'

import { useCallback, useState } from 'react'
import { createClient } from '@/lib/neon/client'
import TypeaheadInput from './TypeaheadInput'

type Props = {
  id?: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

export default function CategoryTypeaheadInput({
  id,
  value,
  onChange,
  placeholder = 'e.g. Whiskey, Wine, Beer',
}: Props) {
  const db = createClient()
  const [options, setOptions] = useState<string[]>([])

  const search = useCallback(
    async (q: string) => {
      const query = q.trim()
      if (!query) {
        const { data } = await db
          .from('items')
          .select('category')
          .not('category', 'is', null)
          .order('category')
          .limit(10)

        const categories = Array.from(
          new Set(
            ((data ?? []) as Array<{ category: string | null }>)
              .map((row) => row.category?.trim() ?? '')
              .filter((c) => c.length > 0)
          )
        )
        setOptions(categories)
        return
      }

      const { data } = await db.rpc('search_item_categories', {
        p_query: query,
        p_limit: 10,
      })

      const categories = ((data ?? []) as Array<{ category: string | null }>)
        .map((row) => row.category?.trim() ?? '')
        .filter((c) => c.length > 0)
      setOptions(categories)
    },
    [db]
  )

  return (
    <TypeaheadInput
      id={id}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      options={options}
      getOptionKey={(category) => category}
      renderOption={(category) => category}
      onSelect={onChange}
      onSearch={search}
    />
  )
}
