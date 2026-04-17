'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { createItem, deleteItem } from '@/lib/actions/items'
import SectionHeader from '@/components/SectionHeader'
import type { Item } from '@/lib/types'

type Props = {
  items: Item[]
}

export default function ItemsList({ items: initialItems }: Props) {
  const [items, setItems] = useState(initialItems)
  const [newName, setNewName] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newVolume, setNewVolume] = useState('')
  const [filterQuery, setFilterQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const normalizedFilter = filterQuery.trim().toLowerCase()
  const filteredItems = normalizedFilter
    ? items.filter(
        (item) =>
          item.name.toLowerCase().includes(normalizedFilter) ||
          (item.category?.toLowerCase().includes(normalizedFilter) ?? false)
      )
    : items

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    setAdding(true)
    setError(null)
    const volumeParsed = newVolume.trim() ? parseInt(newVolume.trim(), 10) : null
    const result = await createItem(newName.trim(), newCategory || null, Number.isFinite(volumeParsed) ? volumeParsed : null)
    setAdding(false)
    if (result.success) {
      setItems((prev) => [...prev, result.data])
      setNewName('')
      setNewCategory('')
      setNewVolume('')
    } else {
      setError(result.error)
    }
  }

  const handleDelete = (id: string) => {
    startTransition(async () => {
      const result = await deleteItem(id)
      if (result.success) {
        setItems((prev) => prev.filter((i) => i.id !== id))
      } else {
        setError(result.error)
      }
    })
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-4 pb-8">
      <div className="mb-5 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3">
        <form onSubmit={handleAdd} className="space-y-2">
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
              disabled={adding || !newName.trim()}
              className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium disabled:opacity-50"
            >
              {adding ? '…' : 'Add'}
            </button>
          </div>
          <input
            type="text"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="Category (optional)"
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

      {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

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
              <li key={item.id} className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-sm">
                <Link
                  href={`/items/${item.id}`}
                  className="flex-1 min-w-0"
                >
                  <p className="text-sm font-medium text-gray-900 truncate">{item.name}</p>
                  {(item.category || item.default_volume_ml != null) && (
                    <p className="text-xs text-gray-400">
                      {item.category ?? 'Uncategorized'}
                      {item.default_volume_ml != null && ` · ${item.default_volume_ml} mL`}
                    </p>
                  )}
                </Link>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className="text-xs text-red-400 hover:text-red-600 ml-3 shrink-0"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
