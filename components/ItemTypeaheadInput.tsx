'use client'

import { useCallback, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Item } from '@/lib/types'
import TypeaheadInput from './TypeaheadInput'

type Suggestion = { item: Item }

type Props = {
  value: string
  onChange: (value: string) => void
  onItemSelect?: (item: Item) => void
  placeholder?: string
  statusText?: string | null
  statusTone?: 'muted' | 'new'
  statusLink?: string | null
}

export default function ItemTypeaheadInput({
  value,
  onChange,
  onItemSelect,
  placeholder = 'Search or create item…',
  statusText = null,
  statusTone = 'muted',
  statusLink = null,
}: Props) {
  const supabase = createClient()
  const [options, setOptions] = useState<Suggestion[]>([])

  const search = useCallback(
    async (q: string) => {
      const trimmed = q.trim()
      if (!trimmed) {
        const { data: items } = await supabase
          .from('items')
          .select('*')
          .order('name')
          .limit(10)
        setOptions((items ?? []).map((item) => ({ item })))
        return
      }

      const { data: items } = await supabase
        .from('items')
        .select('*')
        .or(`name.ilike.%${trimmed}%,category.ilike.%${trimmed}%`)
        .order('name')
        .limit(10)
      setOptions((items ?? []).map((item) => ({ item })))
    },
    [supabase]
  )

  return (
    <TypeaheadInput
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      inputClassName="pr-24"
      options={options}
      getOptionKey={(s) => s.item.id}
      renderOption={(s) => (
        <span className="flex items-center gap-2 w-full">
          <span className="truncate">{s.item.name}</span>
          {s.item.category && (
            <span className="text-xs text-gray-400 ml-auto shrink-0">{s.item.category}</span>
          )}
        </span>
      )}
      onSelect={(s) => {
        onChange(s.item.name)
        onItemSelect?.(s.item)
      }}
      onSearch={search}
      statusText={statusText}
      statusTone={statusTone}
      statusLink={statusLink}
    />
  )
}
