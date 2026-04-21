'use client'

import { useState } from 'react'
import Link from 'next/link'
import { createItem } from '@/lib/actions/items'
import ErrorAlert from '@/components/ErrorAlert'
import SectionHeader from '@/components/SectionHeader'
import type { Item } from '@/lib/types'

type ItemWithCount = Item & {
  purchase_count: number
}

type Props = {
  items: ItemWithCount[]
}

export default function ItemsList({ items: initialItems }: Props) {
  const [items, setItems] = useState(initialItems)
  const [newName, setNewName] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newVolume, setNewVolume] = useState('')
  const [filterQuery, setFilterQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const normalizedFilter = filterQuery.trim().toLowerCase()
  const filteredItems = normalizedFilter
    ? items.filter(
        (item) =>
          item.name.toLowerCase().includes(normalizedFilter) ||
          item.category.toLowerCase().includes(normalizedFilter)
      )
    : items

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) {
      setError('Item name is required.')
      return
    }
    if (!newCategory.trim()) {
      setError('Category is required.')
      return
    }
    setAdding(true)
    setError(null)
    const volumeParsed = newVolume.trim() ? parseInt(newVolume.trim(), 10) : null
    const result = await createItem(newName.trim(), newCategory.trim(), Number.isFinite(volumeParsed) ? volumeParsed : null)
    setAdding(false)
    if (result.success) {
      setItems((prev) => [...prev, { ...result.data, purchase_count: 0 }])
      setNewName('')
      setNewCategory('')
      setNewVolume('')
    } else {
      setError(result.error)
    }
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-4 pb-8">
      <div className="mb-5 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3">
        <form onSubmit={handleAdd} noValidate className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Item name…"
              className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              type="submit"
              disabled={adding || !newName.trim() || !newCategory.trim()}
              className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium disabled:opacity-50"
            >
              {adding ? '…' : 'Add'}
            </button>
          </div>
          <input
            type="text"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="Category *"
            className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <input
            type="number"
            min="1"
            value={newVolume}
            onChange={(e) => setNewVolume(e.target.value)}
            placeholder="Default volume, mL (optional)"
            className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </form>
      </div>

      <div className="mb-5 rounded-xl border border-gray-200 bg-white p-3">
        <input
          type="text"
          value={filterQuery}
          onChange={(e) => setFilterQuery(e.target.value)}
          placeholder="Search items by name or category…"
          className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      {error && <ErrorAlert message={error} className="mb-3" />}

      {items.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No items yet.</p>
      ) : filteredItems.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No items match your filter.</p>
      ) : (
        <>
          <div className="mb-2">
            <SectionHeader title="Saved Items" count={filteredItems.length} />
          </div>

          <ul className="space-y-2">
            {filteredItems.map((item) => (
              <li key={item.id} className="bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-sm">
                <Link
                  href={`/items/${item.id}`}
                  className="flex-1 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <p className="text-sm font-medium text-gray-900 truncate">{item.name}</p>
                      <span
                        className="inline-flex items-center justify-center rounded-full bg-gray-100 text-gray-700 text-[11px] font-semibold px-2 py-0.5 shrink-0"
                        title={`${item.purchase_count} purchase${item.purchase_count === 1 ? '' : 's'}`}
                      >
                        {item.purchase_count}
                      </span>
                    </div>
                    <span className="text-xs text-gray-500 shrink-0 text-right">{item.category}</span>
                  </div>
                  {item.default_volume_ml != null ? (
                    <p className="text-xs text-gray-400">{item.default_volume_ml} mL</p>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
