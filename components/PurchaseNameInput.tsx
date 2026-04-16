'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Item } from '@/lib/types'

type Suggestion =
  | { type: 'item'; item: Item }
  | { type: 'raw_name'; name: string }

type Props = {
  value: string
  onChange: (value: string) => void
  onItemSelect?: (item: Item) => void
  placeholder?: string
}

export default function PurchaseNameInput({
  value,
  onChange,
  onItemSelect,
  placeholder = 'Product name…',
}: Props) {
  const [results, setResults] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const supabase = createClient()

  const search = useCallback(
    async (q: string) => {
      if (!q.trim()) {
        setResults([])
        return
      }

      const [{ data: items }, { data: rawNames }] = await Promise.all([
        supabase
          .from('items')
          .select('*')
          .ilike('name', `%${q}%`)
          .order('name')
          .limit(5),
        supabase
          .from('purchases')
          .select('raw_name')
          .ilike('raw_name', `%${q}%`)
          .limit(10),
      ])

      const seen = new Set<string>()
      const suggestions: Suggestion[] = []

      for (const item of items ?? []) {
        suggestions.push({ type: 'item', item })
        seen.add(item.name.toLowerCase())
      }

      const rawSet = new Set<string>()
      for (const p of rawNames ?? []) {
        const rn = p.raw_name as string
        if (!rawSet.has(rn.toLowerCase()) && !seen.has(rn.toLowerCase())) {
          rawSet.add(rn.toLowerCase())
          suggestions.push({ type: 'raw_name', name: rn })
        }
      }

      setResults(suggestions.slice(0, 10))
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
    if (s.type === 'item') {
      onChange(s.item.name)
      onItemSelect?.(s.item)
    } else {
      onChange(s.name)
    }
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
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoComplete="off"
      />
      {open && results.length > 0 && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
          {results.map((s, i) => (
            <button
              key={i}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); handleSelect(s) }}
              className="w-full text-left px-3 py-2 text-sm hover:bg-indigo-50 transition-colors flex items-center gap-2"
            >
              {s.type === 'item' && (
                <span className="text-xs bg-indigo-100 text-indigo-700 rounded px-1.5 py-0.5 shrink-0">
                  item
                </span>
              )}
              <span className="truncate">
                {s.type === 'item' ? s.item.name : s.name}
              </span>
              {s.type === 'item' && s.item.category && (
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
