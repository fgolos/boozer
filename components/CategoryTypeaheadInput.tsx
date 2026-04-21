'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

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
  const containerRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<string[]>([])

  const search = useCallback(
    async (q: string) => {
      const query = q.trim()
      if (!query) {
        setResults([])
        return
      }

      const { data } = await supabase
        .from('items')
        .select('category')
        .ilike('category', `%${query}%`)
        .order('category')
        .limit(10)

      const unique: string[] = []
      const seen = new Set<string>()

      for (const row of (data ?? []) as Array<{ category: string | null }>) {
        if (!row.category) continue
        const normalized = row.category.trim().toLowerCase()
        if (!normalized || seen.has(normalized)) continue
        seen.add(normalized)
        unique.push(row.category)
      }

      setResults(unique)
    },
    [supabase]
  )

  useEffect(() => {
    const timer = setTimeout(() => {
      if (open) {
        void search(value)
      }
    }, 300)

    return () => clearTimeout(timer)
  }, [open, search, value])

  const handleClickOutside = useCallback((e: MouseEvent) => {
    if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
      setOpen(false)
    }
  }, [])

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [handleClickOutside])

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
        placeholder={placeholder}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoComplete="off"
      />

      {open && results.length > 0 ? (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
          {results.map((category) => (
            <button
              key={category}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                onChange(category)
                setOpen(false)
              }}
              className="w-full text-left px-3 py-2 text-sm hover:bg-indigo-50 transition-colors"
            >
              {category}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
