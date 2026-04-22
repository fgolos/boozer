'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import SectionHeader from '@/components/SectionHeader'
import { createWishlistEntry, deleteWishlistEntry, updateWishlistEntry } from '@/lib/actions/wishlist'
import type { WishlistEntry } from '@/lib/types'
import { route } from '@/lib/routes'

type Props = {
  entries: WishlistEntry[]
}

export default function WishlistPanel({ entries: initialEntries }: Props) {
  const [entries, setEntries] = useState(initialEntries)
  const [newText, setNewText] = useState('')
  const [newNotes, setNewNotes] = useState('')
  const [adding, setAdding] = useState(false)
  const [, startTransition] = useTransition()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [saving, setSaving] = useState(false)

  const handleAdd = async () => {
    if (!newText.trim()) return
    setAdding(true)
    const result = await createWishlistEntry(newText.trim(), newNotes.trim() || null)
    setAdding(false)
    if (result.success) {
      setEntries((prev) => [...prev, result.data])
      setNewText('')
      setNewNotes('')
    }
  }

  const handleDelete = (id: string) => {
    const entry = entries.find((item) => item.id === id)
    const label = entry?.text?.trim() || 'this wishlist item'
    if (!window.confirm(`Delete wishlist item "${label}"?`)) {
      return
    }

    startTransition(async () => {
      const result = await deleteWishlistEntry(id)
      if (result.success) {
        setEntries((prev) => prev.filter((e) => e.id !== id))
      }
    })
  }

  const handleEditStart = (entry: WishlistEntry) => {
    setEditingId(entry.id)
    setEditText(entry.text)
    setEditNotes(entry.notes ?? '')
  }

  const handleEditCancel = () => {
    setEditingId(null)
    setEditText('')
    setEditNotes('')
  }

  const handleEditSave = async (entryId: string) => {
    if (!editText.trim()) return
    setSaving(true)
    const result = await updateWishlistEntry(entryId, {
      text: editText.trim(),
      notes: editNotes.trim() || null,
    })
    setSaving(false)
    if (result.success) {
      setEntries((prev) =>
        prev.map((e) => (e.id === entryId ? result.data : e))
      )
      handleEditCancel()
    }
  }

  if (entries.length === 0 && !adding) {
    return (
      <div className="bg-amber-50 rounded-xl border border-amber-200 px-3 py-2">
        <div className="mb-1.5">
          <SectionHeader title="Wishlist" count={0} tone="amber" />
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); handleAdd() }}
          className="space-y-2 mt-2"
        >
          <input
            type="text"
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Wishlist item…"
            className="w-full border border-amber-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Add notes"
              className="flex-1 border border-amber-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <button
              type="submit"
              disabled={adding || !newText.trim()}
              className="px-3 py-1.5 text-sm bg-amber-500 text-white rounded-lg disabled:opacity-50 active:bg-amber-600"
            >
              Add
            </button>
          </div>
        </form>
      </div>
    )
  }

  return (
    <div className="bg-amber-50 rounded-xl border border-amber-200 px-3 py-2">
      <div className="mb-1.5">
        <SectionHeader title="Wishlist" count={entries.length} tone="amber" />
      </div>

      <ul className="space-y-1">
        {entries.map((entry) => (
          <li key={entry.id}>
            {editingId === entry.id ? (
              <div className="space-y-2 p-2 bg-white rounded-lg border border-amber-300">
                <input
                  type="text"
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  className="w-full text-sm border border-amber-200 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Add notes"
                  className="w-full text-xs border border-amber-200 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-amber-400 text-gray-600"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleEditSave(entry.id)}
                    disabled={saving || !editText.trim()}
                    className="flex-1 text-xs px-2 py-1 bg-amber-500 text-white rounded disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={handleEditCancel}
                    className="flex-1 text-xs px-2 py-1 border border-amber-300 text-amber-700 rounded hover:bg-amber-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={route.purchaseNewFromWishlist(entry.text, entry.id)}
                  className="flex-1 min-w-0 hover:opacity-70"
                >
                  <p className="text-sm text-amber-900 truncate hover:underline">{entry.text}</p>
                  {entry.notes && (
                    <p className="text-xs text-amber-700 truncate">{entry.notes}</p>
                  )}
                </Link>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEditStart(entry)}
                    className="-mx-1 rounded px-1 py-0.5 text-xs font-medium text-amber-700 hover:text-amber-900 hover:bg-amber-100 active:bg-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-300"
                    aria-label="Edit"
                  >
                    Edit
                  </button>
                  <span className="text-xs text-amber-400" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    className="-mx-1 rounded px-1 py-0.5 text-xs font-medium text-red-500 hover:text-red-700 hover:bg-red-50 active:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-200"
                    aria-label="Delete"
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      <form
        onSubmit={(e) => { e.preventDefault(); handleAdd() }}
        className="space-y-2 mt-3"
      >
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Wishlist item…"
          className="w-full border border-amber-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
        />
        <div className="flex gap-2">
          <input
            type="text"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            placeholder="Add notes"
            className="flex-1 border border-amber-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <button
            type="submit"
            disabled={adding || !newText.trim()}
            className="px-3 py-1.5 text-sm bg-amber-500 text-white rounded-lg disabled:opacity-50 active:bg-amber-600"
          >
            Add
          </button>
        </div>
      </form>
    </div>
  )
}
