'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { createWishlistEntry, deleteWishlistEntry } from '@/lib/actions/wishlist'
import type { WishlistEntry } from '@/lib/types'

type Props = {
  entries: WishlistEntry[]
}

export default function WishlistPanel({ entries: initialEntries }: Props) {
  const [entries, setEntries] = useState(initialEntries)
  const [newText, setNewText] = useState('')
  const [adding, setAdding] = useState(false)
  const [, startTransition] = useTransition()

  const handleAdd = async () => {
    if (!newText.trim()) return
    setAdding(true)
    const result = await createWishlistEntry(newText.trim())
    setAdding(false)
    if (result.success) {
      setEntries((prev) => [...prev, result.data])
      setNewText('')
    }
  }

  const handleDelete = (id: string) => {
    startTransition(async () => {
      const result = await deleteWishlistEntry(id)
      if (result.success) {
        setEntries((prev) => prev.filter((e) => e.id !== id))
      }
    })
  }

  if (entries.length === 0 && !adding) {
    return (
      <div className="bg-amber-50 rounded-xl border border-amber-200 p-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-semibold text-amber-900 text-sm">🛒 Wishlist</h2>
          <Link href="/wishlist" className="text-xs text-amber-700 hover:underline">
            Manage
          </Link>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); handleAdd() }}
          className="flex gap-2 mt-2"
        >
          <input
            type="text"
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Add to wishlist…"
            className="flex-1 border border-amber-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <button
            type="submit"
            disabled={adding || !newText.trim()}
            className="px-3 py-1.5 text-sm bg-amber-500 text-white rounded-lg disabled:opacity-50 active:bg-amber-600"
          >
            Add
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="bg-amber-50 rounded-xl border border-amber-200 p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold text-amber-900 text-sm">🛒 Wishlist</h2>
        <Link href="/wishlist" className="text-xs text-amber-700 hover:underline">
          Manage all
        </Link>
      </div>

      <ul className="space-y-2">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-center justify-between gap-2">
            <Link
              href={`/?q=${encodeURIComponent(entry.text)}`}
              className="flex-1 text-sm text-amber-900 hover:text-indigo-600 truncate"
            >
              {entry.text}
            </Link>
            <div className="flex items-center gap-1 shrink-0">
              <Link
                href={`/purchases/new?name=${encodeURIComponent(entry.text)}&from_wishlist=${entry.id}`}
                className="text-xs px-2 py-1 bg-indigo-100 text-indigo-700 rounded-lg hover:bg-indigo-200"
              >
                Buy
              </Link>
              <button
                type="button"
                onClick={() => handleDelete(entry.id)}
                className="text-xs px-2 py-1 text-red-400 hover:text-red-600"
                aria-label="Remove"
              >
                ×
              </button>
            </div>
          </li>
        ))}
      </ul>

      <form
        onSubmit={(e) => { e.preventDefault(); handleAdd() }}
        className="flex gap-2 mt-3"
      >
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Add to wishlist…"
          className="flex-1 border border-amber-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        <button
          type="submit"
          disabled={adding || !newText.trim()}
          className="px-3 py-1.5 text-sm bg-amber-500 text-white rounded-lg disabled:opacity-50 active:bg-amber-600"
        >
          Add
        </button>
      </form>
    </div>
  )
}
