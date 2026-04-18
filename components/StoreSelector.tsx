'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createClient } from '@/lib/supabase/client'
import { createStore } from '@/lib/actions/stores'
import ErrorAlert from '@/components/ErrorAlert'
import type { Store } from '@/lib/types'

type Props = {
  value: Store | null
  onChange: (store: Store | null) => void
  placeholder?: string
}

export default function StoreSelector({ value, onChange, placeholder = 'Search or create store…' }: Props) {
  const [query, setQuery] = useState(value?.name ?? '')
  const [results, setResults] = useState<Store[]>([])
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const supabase = createClient()

  useEffect(() => {
    setQuery(value?.name ?? '')
  }, [value])

  const search = useCallback(
    async (q: string) => {
      if (!q.trim()) {
        const { data } = await supabase
          .from('stores')
          .select('*')
          .order('name')
          .limit(10)
        setResults(data ?? [])
        return
      }
      const { data } = await supabase
        .from('stores')
        .select('*')
        .ilike('name', `%${q}%`)
        .order('name')
        .limit(10)
      setResults(data ?? [])
    },
    [supabase]
  )

  useEffect(() => {
    const timer = setTimeout(() => {
      if (open) search(query)
    }, 300)
    return () => clearTimeout(timer)
  }, [query, open, search])

  const handleFocus = () => {
    setOpen(true)
    search(query)
  }

  const handleClickOutside = useCallback((e: MouseEvent) => {
    if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
      setOpen(false)
    }
  }, [])

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [handleClickOutside])

  const handleSelect = (store: Store) => {
    onChange(store)
    setQuery(store.name)
    setOpen(false)
  }

  const handleCreate = async () => {
    if (!query.trim()) return
    setCreating(true)
    setError(null)
    const result = await createStore(query.trim())
    setCreating(false)
    if (result.success) {
      onChange(result.data)
      setOpen(false)
    } else {
      setError(result.error)
    }
  }

  const exactMatch = results.some(
    (s) => s.name.toLowerCase() === query.trim().toLowerCase()
  )

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          if (!e.target.value) onChange(null)
        }}
        onFocus={handleFocus}
        placeholder={placeholder}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoComplete="off"
      />
      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
          {results.length === 0 && !query.trim() && (
            <p className="px-3 py-2 text-sm text-gray-400">No stores yet</p>
          )}
          {results.map((store) => (
            <button
              key={store.id}
              type="button"
              onMouseDown={(e) => { e.preventDefault(); handleSelect(store) }}
              className="w-full text-left px-3 py-2 text-sm hover:bg-indigo-50 transition-colors"
            >
              {store.name}
            </button>
          ))}
          {query.trim() && !exactMatch && (
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); handleCreate() }}
              disabled={creating}
              className="w-full text-left px-3 py-2 text-sm text-indigo-600 hover:bg-indigo-50 border-t border-gray-100 transition-colors"
            >
              {creating ? 'Creating…' : `+ Create "${query.trim()}"`}
            </button>
          )}
          {error && (
            <div className="px-2 py-2 border-t border-gray-100">
              <ErrorAlert message={error} compact={true} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
