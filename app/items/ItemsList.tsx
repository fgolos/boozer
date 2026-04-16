'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { createItem, deleteItem } from '@/lib/actions/items'
import type { Item } from '@/lib/types'

type Props = {
  items: Item[]
}

export default function ItemsList({ items: initialItems }: Props) {
  const [items, setItems] = useState(initialItems)
  const [newName, setNewName] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    setAdding(true)
    setError(null)
    const result = await createItem(newName.trim(), newCategory || null)
    setAdding(false)
    if (result.success) {
      setItems((prev) => [...prev, result.data])
      setNewName('')
      setNewCategory('')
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
      <form onSubmit={handleAdd} className="space-y-2 mb-5">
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
      </form>

      {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

      {items.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No items yet.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-sm">
              <Link
                href={`/items/${item.id}`}
                className="flex-1 min-w-0"
              >
                <p className="text-sm font-medium text-gray-900 truncate">{item.name}</p>
                {item.category && (
                  <p className="text-xs text-gray-400">{item.category}</p>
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
      )}
    </div>
  )
}
