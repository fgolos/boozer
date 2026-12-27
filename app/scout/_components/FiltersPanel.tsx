'use client'

import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Input, inputTextClass } from '@/components/ui/Field'
import { Card } from '@/components/ui/Surfaces'
import { formatVolume } from '@/lib/scout/normalize'
import { CITIES, type ExcludedKeyword } from '@/lib/scout-ui/preferences'

function Group({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-1 text-sm font-semibold text-ink">{title}</legend>
      {children}
      {action}
    </fieldset>
  )
}

const ClearButton = ({ onClick }: { onClick: () => void }) => (
  <Button variant="ghost" onClick={onClick}>Any</Button>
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
    <Card className="space-y-4">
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
        <label className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
          <span>My city</span>
          <select
            value={props.city ?? ''}
            onChange={(event) => props.onCity(event.target.value || null)}
            className={`ui-focus max-w-full rounded-xl border border-line-strong px-2 ${inputTextClass}`}
          >
            {CITIES.map((city) => <option key={city} value={city}>{city}</option>)}
            <option value="">Elsewhere in Lithuania</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center justify-between gap-3 text-sm text-ink-muted">
          <span>Include delivery or pickup fee in prices per litre</span>
          <input
            type="checkbox"
            checked={props.includeShipping}
            onChange={(event) => props.onIncludeShipping(event.target.checked)}
            className="ui-focus size-5 shrink-0 accent-brand"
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
          <Input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="e.g. spritz, gift box"
            aria-label="Word to exclude"
            enterKeyHint="done"
            className="flex-1"
          />
          <Button type="submit" variant="secondary" disabled={!keyword.trim()}>
            Exclude
          </Button>
        </form>
        {props.keywords.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {props.keywords.map(({ entry, hidden }) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => props.onRemoveKeyword(entry.id)}
                  aria-label={`Stop excluding ${entry.keyword}`}
                  className="ui-focus inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-200 bg-warning-soft px-3 text-sm font-medium text-warning"
                >
                  {entry.keyword} <span className="opacity-70">{hidden}</span> <span aria-hidden="true">×</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-ink-muted">Offers containing an excluded word are hidden for this product, also on later visits.</p>
        )}
      </Group>
    </Card>
  )
}
