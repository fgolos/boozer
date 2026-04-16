'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { createWishlistEntry, updateWishlistEntry, deleteWishlistEntry } from '@/lib/actions/wishlist'
import type { WishlistEntry } from '@/lib/types'

type Props = {
  entries: WishlistEntry[]
}

export default function WishlistPageContent({ entries: initialEntries }: Props) {
  const [entries, setEntries] = useState(initialEntries)
  const [newText, setNewText] = useState('')
  const [newNotes, setNewNotes] = useState('')
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [, startTransition] = useTransition()

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newText.trim()) return
    setAdding(true)
    setError(null)
    const result = await createWishlistEntry(newText.trim(), newNotes || null)
    setAdding(false)
    if (result.success) {
      setEntries((prev) => [result.data, ...prev])
      setNewText('')
      setNewNotes('')
    } else {
      setError(result.error)
    }
  }

  const handleEditStart = (entry: WishlistEntry) => {
    setEditingId(entry.id)
    setEditText(entry.text)
    setEditNotes(entry.notes ?? '')
  }

  const handleEditSave = (id: string) => {
    startTransition(async () => {
      const result = await updateWishlistEntry(id, {
        text: editText.trim(),
        notes: editNotes || null,
      })
      if (result.success) {
        setEntries((prev) =>
          prev.map((e) => (e.id === id ? result.data : e))
        )
        setEditingId(null)
      }
    })
  }

  const handleDelete = (id: string) => {
    startTransition(async () => {
      const result = await deleteWishlistEntry(id)
      if (result.success) {
        setEntries((prev) => prev.filter((e) => e.id !== id))
      }
    })
  }

  return (
    <div className="max-w-lg mx-auto px-4 pt-4 pb-8">
      <form onSubmit={handleAdd} className="space-y-2 mb-6">
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Add to wishlist…"
          className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        <div className="flex gap-2">
          <input
            type="text"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            placeholder="Notes (optional)"
            className="flex-1 border border-gray-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <button
            type="submit"
            disabled={adding || !newText.trim()}
            className="px-4 py-2 bg-amber-500 text-white rounded-xl text-sm font-medium disabled:opacity-50"
          >
            {adding ? '…' : 'Add'}
          </button>
        </div>
      </form>

      {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

      {entries.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-8">
          Your wishlist is empty.
        </p>
      ) : (
        <ul className="space-y-3">
          {entries.map((entry) =>
            editingId === entry.id ? (
              <li key={entry.id} className="bg-white rounded-xl border border-amber-300 p-4 space-y-2">
                <input
                  type="text"
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                  autoFocus
                />
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Notes"
                  className="w-full border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleEditSave(entry.id)}
                    className="text-xs px-3 py-1.5 bg-amber-500 text-white rounded-lg"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="text-xs px-3 py-1.5 border border-gray-200 text-gray-500 rounded-lg"
                  >
                    Cancel
                  </button>
                </div>
              </li>
            ) : (
              <li key={entry.id} className="bg-white rounded-xl border border-gray-200 px-4 py-3 shadow-sm flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <Link
                    href={`/?q=${encodeURIComponent(entry.text)}`}
                    className="text-sm font-medium text-gray-900 hover:text-indigo-600 block truncate"
                  >
                    {entry.text}
                  </Link>
                  {entry.notes && (
                    <p className="text-xs text-gray-400 truncate">{entry.notes}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Link
                    href={`/purchases/new?name=${encodeURIComponent(entry.text)}&from_wishlist=${entry.id}`}
                    className="text-xs px-2 py-1 bg-indigo-100 text-indigo-700 rounded-lg hover:bg-indigo-200"
                  >
                    Buy
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleEditStart(entry)}
                    className="text-xs px-2 py-1 text-gray-400 hover:text-gray-600"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    className="text-xs px-2 py-1 text-red-400 hover:text-red-600"
                  >
                    ×
                  </button>
                </div>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  )
}
