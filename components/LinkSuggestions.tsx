'use client'

import { useState, useTransition } from 'react'
import { linkPurchasesToItem } from '@/lib/actions/items'
import type { Purchase } from '@/lib/types'
import { formatPrice, formatDate } from '@/lib/types'

type Props = {
  itemId: string
  suggestions: Purchase[]
}

export default function LinkSuggestions({ itemId, suggestions }: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [, startTransition] = useTransition()
  const [done, setDone] = useState(false)

  if (!suggestions.length) return null
  if (done) return null

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleLink = () => {
    if (!selected.size) return
    startTransition(async () => {
      await linkPurchasesToItem(itemId, [...selected])
      setDone(true)
    })
  }

  return (
    <div className="mt-6">
      <h3 className="text-sm font-semibold text-gray-700 mb-2">
        💡 Suggested unlinked purchases
      </h3>
      <p className="text-xs text-gray-400 mb-3">
        Select purchases to link to this item
      </p>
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
                  {formatPrice(p.unit_price_eur)} · {formatDate(p.purchased_at)}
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
