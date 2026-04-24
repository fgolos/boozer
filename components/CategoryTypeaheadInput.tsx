'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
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
  const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const listboxId = useId()
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<string[]>([])
  const [highlightedIndex, setHighlightedIndex] = useState(-1)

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
              .filter((category) => category.length > 0)
          )
        )

        setResults(categories)
        return
      }

      const { data } = await supabase.rpc('search_item_categories', {
        p_query: query,
        p_limit: 10,
      })

      const categories = ((data ?? []) as Array<{ category: string | null }>)
        .map((row) => row.category?.trim() ?? '')
        .filter((category) => category.length > 0)

      setResults(categories)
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

  const handleSelect = (category: string) => {
    onChange(category)
    setOpen(false)
    setHighlightedIndex(-1)
  }

  const activeDescendantId =
    highlightedIndex >= 0 && highlightedIndex < results.length
      ? `${listboxId}-option-${highlightedIndex}`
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

    const key = results[highlightedIndex]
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
        onFocus={() => setOpen(true)}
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
              void search(value)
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
              void search(value)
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
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeDescendantId}
      />

      {open && results.length > 0 ? (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto"
        >
          {results.map((category, index) => (
            <button
              id={`${listboxId}-option-${index}`}
              key={category}
              type="button"
              role="option"
              aria-selected={index === highlightedIndex}
              ref={(el) => {
                if (el) {
                  optionRefs.current.set(category, el)
                } else {
                  optionRefs.current.delete(category)
                }
              }}
              onMouseDown={(e) => {
                e.preventDefault()
              }}
              onClick={() => {
                handleSelect(category)
              }}
              onMouseEnter={() => {
                setHighlightedIndex(index)
              }}
              className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                index === highlightedIndex ? 'bg-indigo-100' : 'hover:bg-indigo-50'
              }`}
            >
              {category}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
