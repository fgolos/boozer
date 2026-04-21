'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Item } from '@/lib/types'

type Suggestion = {
  item: Item
}

type Props = {
  value: string
  onChange: (value: string) => void
  onItemSelect?: (item: Item) => void
  placeholder?: string
  statusText?: string | null
  statusTone?: 'muted' | 'new'
}

export default function PurchaseNameInput({
  value,
  onChange,
  onItemSelect,
  placeholder = 'Search or create item…',
  statusText = null,
  statusTone = 'muted',
}: Props) {
  const [results, setResults] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const supabase = createClient()

  const search = useCallback(
    async (q: string) => {
      const trimmed = q.trim()
      if (!trimmed) {
        setResults([])
        return
      }

      const { data: items } = await supabase
        .from('items')
        .select('*')
        .or(`name.ilike.%${trimmed}%,category.ilike.%${trimmed}%`)
        .order('name')
        .limit(10)

      setResults((items ?? []).map((item) => ({ item })))
    },
    [supabase]
  )

  useEffect(() => {
    const timer = setTimeout(() => {
      if (open) search(value)
    }, 300)
    return () => clearTimeout(timer)
  }, [value, open, search])

  const handleClickOutside = useCallback((e: MouseEvent) => {
    if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
      setOpen(false)
    }
  }, [])

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [handleClickOutside])

  const handleSelect = (s: Suggestion) => {
    onChange(s.item.name)
    onItemSelect?.(s.item)
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => { onChange(e.target.value); setOpen(true) }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-24 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoComplete="off"
      />
      {statusText ? (
        <span
          className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs truncate max-w-[45%] ${
            statusTone === 'new' ? 'text-amber-600' : 'text-gray-400'
          }`}
        >
          {statusText}
        </span>
      ) : null}
      {open && results.length > 0 && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
          {results.map((s) => (
            <button
              key={s.item.id}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); handleSelect(s) }}
              className="w-full text-left px-3 py-2 text-sm hover:bg-indigo-50 transition-colors flex items-center gap-2"
            >
              <span className="truncate">
                {s.item.name}
              </span>
              {s.item.category && (
                <span className="text-xs text-gray-400 ml-auto shrink-0">
                  {s.item.category}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
