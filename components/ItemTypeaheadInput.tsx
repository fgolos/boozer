'use client'

import { useCallback, useState } from 'react'
import { createClient } from '@/lib/neon/client'
import type { Item } from '@/lib/types'
import TypeaheadInput from './TypeaheadInput'

type Suggestion = { item: Item }

type Props = {
  id?: string
  value: string
  onChange: (value: string) => void
  onItemSelect?: (item: Item) => void
  placeholder?: string
  statusText?: string | null
  statusTone?: 'muted' | 'new'
  statusLink?: string | null
}

export default function ItemTypeaheadInput({
  id,
  value,
  onChange,
  onItemSelect,
  placeholder = 'Search or create item…',
  statusText = null,
  statusTone = 'muted',
  statusLink = null,
}: Props) {
  const db = createClient()
  const [options, setOptions] = useState<Suggestion[]>([])

  const search = useCallback(
    async (q: string) => {
      const trimmed = q.trim()
      if (!trimmed) {
        const { data: items } = await db
          .from('items')
          .select('*')
          .order('name')
          .limit(10)
        setOptions((items ?? []).map((item) => ({ item })))
        return
      }

      const { data: items } = await db
        .from('items')
        .select('*')
        .or(`name.ilike.%${trimmed}%,category.ilike.%${trimmed}%`)
        .order('name')
        .limit(10)
      setOptions((items ?? []).map((item) => ({ item })))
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
      getOptionKey={(s) => s.item.id}
      renderOption={(s) => (
        <span className="flex items-center gap-2 w-full">
          <span className="truncate">{s.item.name}</span>
          {s.item.category && (
            <span className="ml-auto max-w-[45%] shrink-0 truncate text-xs text-ink-subtle">{s.item.category}</span>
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
