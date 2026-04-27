'use client'

import { useState, useEffect, useRef, useCallback, useId } from 'react'
import Link from 'next/link'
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
  const [results, setResults] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const containerRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const listboxId = useId()
  const supabase = createClient()

  const search = useCallback(
    async (q: string) => {
      const trimmed = q.trim()
      if (!trimmed) {
        const { data: items } = await supabase
          .from('items')
          .select('*')
          .order('name')
          .limit(10)

        setResults((items ?? []).map((item) => ({ item })))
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
    setHighlightedIndex(-1)
  }

  const activeDescendantId =
    highlightedIndex >= 0 && highlightedIndex < results.length
      ? `${listboxId}-option-${results[highlightedIndex].item.id}`
      : undefined

  useEffect(() => {
    if (!open) {
      setHighlightedIndex(-1)
      return
    }

    if (highlightedIndex === -1 && results.length > 0) {
      setHighlightedIndex(0)
      return
    }

    if (highlightedIndex >= results.length) {
      setHighlightedIndex(results.length - 1)
    }
  }, [open, highlightedIndex, results.length])

  useEffect(() => {
    if (!open || highlightedIndex < 0 || highlightedIndex >= results.length) {
      return
    }

    const key = results[highlightedIndex].item.id
    const optionEl = optionRefs.current.get(key)
    if (!optionEl) return

    optionEl.scrollIntoView({ block: 'nearest' })
  }, [open, highlightedIndex, results])

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
          setHighlightedIndex(-1)
        }}
        onFocus={() => {
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (open) {
              e.preventDefault()
              setOpen(false)
              setHighlightedIndex(-1)
            }
            return
          }

          if (e.key === 'ArrowDown') {
            e.preventDefault()
            if (!open || results.length === 0) {
              setOpen(true)
              search(value)
            }
            setHighlightedIndex((prev) => {
              if (results.length === 0) return -1
              if (prev < 0) return 0
              return (prev + 1) % results.length
            })
            return
          }

          if (e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open || results.length === 0) {
              setOpen(true)
              search(value)
            }
            setHighlightedIndex((prev) => {
              if (results.length === 0) return -1
              if (prev < 0) return results.length - 1
              return (prev - 1 + results.length) % results.length
            })
            return
          }

          if (e.key === 'Enter' && open && highlightedIndex >= 0 && highlightedIndex < results.length) {
            e.preventDefault()
            handleSelect(results[highlightedIndex])
            return
          }

          if (e.key === 'Tab') {
            setOpen(false)
            setHighlightedIndex(-1)
          }
        }}
        placeholder={placeholder}
        className="w-full border border-gray-300 rounded-lg px-3 py-2 pr-24 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeDescendantId}
      />
      {statusText ? (
        statusTone === 'muted' && statusLink ? (
          <Link
            href={statusLink}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs truncate max-w-[45%] text-indigo-500 hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {statusText}
          </Link>
        ) : (
          <span
            className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs truncate max-w-[45%] ${
              statusTone === 'new' ? 'text-amber-600' : 'text-gray-400'
            }`}
          >
            {statusText}
          </span>
        )
      ) : null}
      {open && results.length > 0 && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto"
        >
          {results.map((s, index) => (
            <button
              id={`${listboxId}-option-${s.item.id}`}
              key={s.item.id}
              type="button"
              role="option"
              aria-selected={index === highlightedIndex}
              ref={(el) => {
                if (el) {
                  optionRefs.current.set(s.item.id, el)
                } else {
                  optionRefs.current.delete(s.item.id)
                }
              }}
              onMouseDown={(e) => {
                e.preventDefault()
              }}
              onClick={() => {
                handleSelect(s)
              }}
              onMouseEnter={() => {
                setHighlightedIndex(index)
              }}
              className={`w-full text-left px-3 py-2 text-sm transition-colors flex items-center gap-2 ${
                index === highlightedIndex ? 'bg-indigo-100' : 'hover:bg-indigo-50'
              }`}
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
