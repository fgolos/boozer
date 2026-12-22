'use client'

import { useState, type ReactNode } from 'react'
import { formatVolume } from '@/lib/scout/normalize'
import { CITIES, type ExcludedKeyword } from '@/lib/scout-ui/preferences'

export function Chip({ selected, onClick, children, label }: { selected: boolean; onClick: () => void; children: ReactNode; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={onClick}
      className={`min-h-10 rounded-full border px-3 text-xs font-medium ${selected ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}
    >
      {children}
    </button>
  )
}

function Group({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <div className="flex min-h-6 items-center justify-between">
        <legend className="text-xs font-semibold text-gray-600">{title}</legend>
        {action}
      </div>
      {children}
    </fieldset>
  )
}

const ClearButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" onClick={onClick} className="text-xs font-medium text-indigo-700">Any</button>
)

type Props = {
  sizes: number[]
  sizeFilter: number[]
  onToggleSize: (size: number) => void
  onClearSizes: () => void
  stores: { id: string; name: string; count: number }[]
  storeFilter: string[]
  onToggleStore: (id: string) => void
  onClearStores: () => void
  city: string | null
  onCity: (city: string | null) => void
  includeShipping: boolean
  onIncludeShipping: (value: boolean) => void
  keywords: { entry: ExcludedKeyword; hidden: number }[]
  onAddKeyword: (keyword: string) => void
  onRemoveKeyword: (id: string) => void
}

export default function FiltersPanel(props: Props) {
  const [keyword, setKeyword] = useState('')

  return (
    <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
      {props.sizes.length > 0 && (
        <Group title="Bottle size" action={props.sizeFilter.length > 0 ? <ClearButton onClick={props.onClearSizes} /> : null}>
          <div className="flex flex-wrap gap-1.5">
            {props.sizes.map((size) => (
              <Chip key={size} selected={props.sizeFilter.includes(size)} onClick={() => props.onToggleSize(size)}>
                {formatVolume(size)}
              </Chip>
            ))}
          </div>
        </Group>
      )}

      {props.stores.length > 0 && (
        <Group title="Retailers" action={props.storeFilter.length > 0 ? <ClearButton onClick={props.onClearStores} /> : null}>
          <div className="flex flex-wrap gap-1.5">
            {props.stores.map((store) => (
              <Chip key={store.id} selected={props.storeFilter.includes(store.id)} onClick={() => props.onToggleStore(store.id)}>
                {store.name} <span className="opacity-70">{store.count}</span>
              </Chip>
            ))}
          </div>
        </Group>
      )}

      <Group title="Delivery and pickup">
        <label className="flex items-center justify-between gap-3 text-sm text-gray-700">
          <span>My city</span>
          <select
            value={props.city ?? ''}
            onChange={(event) => props.onCity(event.target.value || null)}
            className="min-h-10 rounded-lg border border-gray-300 bg-white px-2 text-sm"
          >
            {CITIES.map((city) => <option key={city} value={city}>{city}</option>)}
            <option value="">Elsewhere in Lithuania</option>
          </select>
        </label>
        <label className="flex min-h-10 items-center justify-between gap-3 text-sm text-gray-700">
          <span>Include delivery or pickup fee in prices per litre</span>
          <input
            type="checkbox"
            checked={props.includeShipping}
            onChange={(event) => props.onIncludeShipping(event.target.checked)}
            className="h-5 w-5 accent-indigo-600"
          />
        </label>
      </Group>

      <Group title="Excluded words">
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (!keyword.trim()) return
            props.onAddKeyword(keyword)
            setKeyword('')
          }}
        >
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="e.g. spritz, gift box"
            aria-label="Word to exclude"
            enterKeyHint="done"
            className="min-h-10 min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 text-base sm:text-sm"
          />
          <button type="submit" disabled={!keyword.trim()} className="min-h-10 rounded-lg border border-gray-300 px-3 text-sm font-medium text-gray-700 disabled:opacity-40">
            Exclude
          </button>
        </form>
        {props.keywords.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {props.keywords.map(({ entry, hidden }) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => props.onRemoveKeyword(entry.id)}
                  aria-label={`Stop excluding ${entry.keyword}`}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 text-xs font-medium text-amber-900"
                >
                  {entry.keyword} <span className="opacity-70">{hidden}</span> <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-gray-500">Offers containing an excluded word are hidden for this product, also on later visits.</p>
        )}
      </Group>
    </div>
  )
}
