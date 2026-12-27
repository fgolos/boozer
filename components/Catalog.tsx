'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'
import { SearchField } from './ui/Field'
import { ROUTES } from '@/lib/routes'
import { useTabHref } from '@/lib/tab-memory'

type Section = typeof ROUTES.items | typeof ROUTES.stores

export function useCatalogFilter(section: Section) {
  const params = useSearchParams()
  const [filterQuery, setQuery] = useState(params?.get('q') ?? '')
  const href = (value: string) => value ? `${section}?q=${encodeURIComponent(value)}` : section
  function setFilterQuery(value: string) {
    setQuery(value)
    window.history.replaceState(null, '', href(value))
  }
  return { filterQuery, setFilterQuery, returnTo: href(filterQuery) }
}

export function CatalogSections({ section, returnTo }: { section: Section; returnTo: string }) {
  const items = useTabHref(ROUTES.items)
  const stores = useTabHref(ROUTES.stores)
  return (
    <nav aria-label="Catalog section" className="grid grid-cols-2 rounded-xl border border-line bg-gray-100 p-1">
      {([ROUTES.items, ROUTES.stores] as const).map(path => (
        <Link key={path} href={section === path ? returnTo : path === ROUTES.items ? items : stores}
          onNavigate={section === path ? event => event.preventDefault() : undefined}
          aria-current={section === path ? 'page' : undefined}
          className={`ui-focus grid min-h-11 place-items-center rounded-lg text-sm font-semibold ${section === path ? 'bg-surface text-brand-strong shadow-sm' : 'text-ink-muted'}`}>
          {path === ROUTES.items ? 'Items' : 'Stores'}
        </Link>
      ))}
    </nav>
  )
}

export function CatalogSearch({ query, onChange, label, placeholder }: {
  query: string
  onChange: (value: string) => void
  label: string
  placeholder: string
}) {
  const field = useRef<HTMLInputElement>(null)
  return (
    <div className="relative">
      <svg aria-hidden="true" className="pointer-events-none absolute top-3 left-3 text-ink-muted" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
      </svg>
      <SearchField ref={field} label={label} value={query} placeholder={placeholder} onChange={e => onChange(e.target.value)}
        className="pl-10 pr-11 [&::-webkit-search-cancel-button]:appearance-none" />
      {query && (
        <button type="button" className="ui-focus absolute inset-y-0 right-0 w-11 rounded-xl text-xl text-ink-muted"
          aria-label="Clear filter" onClick={() => { onChange(''); field.current?.focus() }}>×</button>
      )}
    </div>
  )
}
