'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'

type Props<T> = {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  /** Extra classes added to the input element (e.g. 'pr-24' when a status badge is shown). */
  inputClassName?: string

  options: T[]
  getOptionKey: (option: T) => string
  renderOption: (option: T, highlighted: boolean) => ReactNode
  onSelect: (option: T) => void
  /** Called (debounced 300 ms) whenever the query changes or the dropdown opens. */
  onSearch: (query: string) => void
  /** Shown inside the dropdown when options is empty. */
  emptyContent?: ReactNode

  statusText?: string | null
  statusTone?: 'muted' | 'new'
  statusLink?: string | null
}

export default function TypeaheadInput<T>({
  value,
  onChange,
  placeholder,
  inputClassName,
  options,
  getOptionKey,
  renderOption,
  onSelect,
  onSearch,
  emptyContent,
  statusText = null,
  statusTone = 'muted',
  statusLink = null,
}: Props<T>) {
  const [open, setOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const containerRef = useRef<HTMLDivElement>(null)
  const optionRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const listboxId = useId()

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      if (open) onSearch(value)
    }, 300)
    return () => clearTimeout(timer)
  }, [open, value, onSearch])

  // Click outside → close
  const handleClickOutside = useCallback((e: MouseEvent) => {
    if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
      setOpen(false)
      setHighlightedIndex(-1)
    }
  }, [])

  useEffect(() => {
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [handleClickOutside])

  // Scroll highlighted option into view
  useEffect(() => {
    if (!open || highlightedIndex < 0 || highlightedIndex >= options.length) return
    const key = getOptionKey(options[highlightedIndex])
    optionRefs.current.get(key)?.scrollIntoView({ block: 'nearest' })
  }, [open, highlightedIndex, options, getOptionKey])

  const handleSelect = (option: T) => {
    onSelect(option)
    setOpen(false)
    setHighlightedIndex(-1)
  }

  const activeDescendantId =
    highlightedIndex >= 0 && highlightedIndex < options.length
      ? `${listboxId}-option-${getOptionKey(options[highlightedIndex])}`
      : undefined

  const showDropdown = open && (options.length > 0 || !!emptyContent)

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
            if (!open || options.length === 0) {
              setOpen(true)
              onSearch(value)
            }
            setHighlightedIndex((prev) => {
              if (options.length === 0) return -1
              if (prev < 0) return 0
              return (prev + 1) % options.length
            })
            return
          }

          if (e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open || options.length === 0) {
              setOpen(true)
              onSearch(value)
            }
            setHighlightedIndex((prev) => {
              if (options.length === 0) return -1
              if (prev < 0) return options.length - 1
              return (prev - 1 + options.length) % options.length
            })
            return
          }

          if (
            e.key === 'Enter' &&
            open &&
            highlightedIndex >= 0 &&
            highlightedIndex < options.length
          ) {
            e.preventDefault()
            handleSelect(options[highlightedIndex])
            return
          }

          if (e.key === 'Tab') {
            setOpen(false)
            setHighlightedIndex(-1)
          }
        }}
        placeholder={placeholder}
        className={`w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500${inputClassName ? ` ${inputClassName}` : ''}`}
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

      {showDropdown ? (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto"
        >
          {options.length === 0 && emptyContent}
          {options.map((option, index) => {
            const key = getOptionKey(option)
            const highlighted = index === highlightedIndex
            return (
              <button
                id={`${listboxId}-option-${key}`}
                key={key}
                type="button"
                role="option"
                aria-selected={highlighted}
                ref={(el) => {
                  if (el) optionRefs.current.set(key, el)
                  else optionRefs.current.delete(key)
                }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(option)}
                onMouseEnter={() => setHighlightedIndex(index)}
                className={`w-full text-left px-3 py-2 text-sm transition-colors ${
                  highlighted ? 'bg-indigo-100' : 'hover:bg-indigo-50'
                }`}
              >
                {renderOption(option, highlighted)}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
