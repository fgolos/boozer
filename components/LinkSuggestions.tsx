'use client'

import { useState, useTransition } from 'react'
import SectionHeader from '@/components/SectionHeader'
import { linkPurchasesToItem } from '@/lib/actions/items'
import type { Purchase } from '@/lib/types'
import { computePricePerLiter, formatPricePerLiter, formatDate } from '@/lib/types'

type Props = {
  itemId: string
  suggestions: Purchase[]
}

export default function LinkSuggestions({ itemId, suggestions: initialSuggestions }: Props) {
  const [suggestions, setSuggestions] = useState(initialSuggestions)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [, startTransition] = useTransition()

  if (!suggestions.length) return null

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    const allSelected = suggestions.every((p) => selected.has(p.id))
    if (allSelected) {
      setSelected(new Set())
    } else {
      setSelected(new Set(suggestions.map((p) => p.id)))
    }
  }

  const handleLink = () => {
    if (!selected.size) return
    const ids = [...selected]
    startTransition(async () => {
      await linkPurchasesToItem(itemId, ids)
      setSuggestions((prev) => prev.filter((p) => !ids.includes(p.id)))
      setSelected(new Set())
    })
  }

  return (
    <div className="mt-6">
      <div className="mb-2">
        <SectionHeader
          as="h3"
          title="Suggested Unlinked Purchases"
          count={suggestions.length}
          action={(
            <button
              type="button"
              onClick={toggleAll}
              className="text-xs text-indigo-600 hover:text-indigo-700"
            >
              {selected.size === suggestions.length ? 'Deselect all' : 'Select all'}
            </button>
          )}
        />
      </div>
      <ul className="space-y-2">
        {suggestions.map((p) => (
          <li key={p.id}>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={selected.has(p.id)}
                onChange={() => toggle(p.id)}
                className="rounded border-gray-300 text-indigo-600"
              />
              <div className="text-sm">
                <span className="font-medium">{p.raw_name}</span>
                <span className="text-gray-400 ml-2 text-xs">
                  {formatPricePerLiter(computePricePerLiter(p.unit_price_eur, p.unit_volume_ml))} · {formatDate(p.purchased_at)}
                </span>
              </div>
            </label>
          </li>
        ))}
      </ul>
      {selected.size > 0 && (
        <button
          type="button"
          onClick={handleLink}
          className="mt-3 px-4 py-1.5 text-sm bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
        >
          Link {selected.size} purchase{selected.size > 1 ? 's' : ''}
        </button>
      )}
    </div>
  )
}
