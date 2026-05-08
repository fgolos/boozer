'use client'

import { useCallback, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import TypeaheadInput from './TypeaheadInput'

type Props = {
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

export default function CategoryTypeaheadInput({
  value,
  onChange,
  placeholder = 'e.g. Whiskey, Wine, Beer',
}: Props) {
  const supabase = createClient()
  const [options, setOptions] = useState<string[]>([])

  const search = useCallback(
    async (q: string) => {
      const query = q.trim()
      if (!query) {
        const { data } = await supabase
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

      const { data } = await supabase.rpc('search_item_categories', {
        p_query: query,
        p_limit: 10,
      })

      const categories = ((data ?? []) as Array<{ category: string | null }>)
        .map((row) => row.category?.trim() ?? '')
        .filter((c) => c.length > 0)
      setOptions(categories)
    },
    [supabase]
  )

  return (
    <TypeaheadInput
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
