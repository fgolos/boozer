'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { createStore, deleteStore } from '@/lib/actions/stores'
import type { Store } from '@/lib/types'

type Props = {
  stores: Store[]
}

export default function StoresList({ stores: initialStores }: Props) {
  const [stores, setStores] = useState(initialStores)
  const [newName, setNewName] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    setAdding(true)
    setError(null)
    const result = await createStore(newName.trim())
    setAdding(false)
    if (result.success) {
      setStores((prev) => [...prev, result.data])
      setNewName('')
    } else {
      setError(result.error)
    }
  }

  const handleDelete = (id: string) => {
    startTransition(async () => {
      const result = await deleteStore(id)
      if (result.success) {
        setStores((prev) => prev.filter((s) => s.id !== id))
      } else {
        setError(result.error)
      }
    })
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-4 pb-8">
      <form onSubmit={handleAdd} className="flex gap-2 mb-5">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Add a store…"
          className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={adding || !newName.trim()}
          className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-medium disabled:opacity-50"
        >
          {adding ? '…' : 'Add'}
        </button>
      </form>

      {error && (
        <p className="text-sm text-red-600 mb-3">{error}</p>
      )}

      {stores.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">No stores yet.</p>
      ) : (
        <ul className="space-y-2">
          {stores.map((store) => (
            <li key={store.id} className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-sm">
              <Link
                href={`/stores/${store.id}`}
                className="flex-1 text-sm font-medium text-gray-900 hover:text-indigo-600"
              >
                {store.name}
                {store.geo_lat && (
                  <span className="ml-2 text-xs text-gray-400">📍</span>
                )}
              </Link>
              <button
                type="button"
                onClick={() => handleDelete(store.id)}
                className="text-xs text-red-400 hover:text-red-600 ml-3"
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
