'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import InlineField, { inlineFieldTrailingClass } from '@/components/InlineField'

type Props<T> = {
  id?: string
  value: string
  onChange: (value: string) => void
  placeholder?: string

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
  id,
  value,
  onChange,
  placeholder,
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
      <InlineField
        id={id}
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
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeDescendantId}
        trailing={statusText ? (
        statusTone === 'muted' && statusLink ? (
          <Link
            href={statusLink}
            className={`ui-focus ${inlineFieldTrailingClass} text-brand-strong underline`}
            onClick={(e) => e.stopPropagation()}
          >
            {statusText}
          </Link>
        ) : (
          <span
            className={`pointer-events-none ${inlineFieldTrailingClass} ${
              statusTone === 'new' ? 'text-warning' : 'text-ink-subtle'
            }`}
          >
            {statusText}
          </span>
        )
        ) : null}
      />

      {showDropdown ? (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-50 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-line bg-surface shadow-lg"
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
                className={`ui-focus min-h-11 w-full px-3 py-2 text-left text-sm transition-colors ${
                  highlighted ? 'bg-brand-soft' : 'hover:bg-canvas'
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
