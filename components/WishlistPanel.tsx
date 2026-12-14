'use client'

import { useEffect, useEffectEvent, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import LinkifiedText from '@/components/LinkifiedText'
import SectionHeader from '@/components/SectionHeader'
import ErrorAlert from '@/components/ErrorAlert'
import { createWishlistEntry, deleteWishlistEntry, updateWishlistEntry } from '@/lib/actions/wishlist'
import type { WishlistEntry } from '@/lib/types'
import { route } from '@/lib/routes'

type Props = {
  entries: WishlistEntry[]
}

export default function WishlistPanel({ entries: initialEntries }: Props) {
  const pathname = usePathname()
  const [entries, setEntries] = useState(initialEntries)
  const [newText, setNewText] = useState('')
  const [newNotes, setNewNotes] = useState('')
  const [adding, setAdding] = useState(false)
  const [, startTransition] = useTransition()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [editVersion, setEditVersion] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)

  const reconcileEntries = useEffectEvent((remoteEntries: WishlistEntry[]) => {
    setEntries((current) => {
      const remoteById = new Map(remoteEntries.map((entry) => [entry.id, entry]))
      const next = current
        .filter((entry) => remoteById.has(entry.id) || entry.id === editingId)
        .map((entry) => entry.id === editingId ? entry : remoteById.get(entry.id) ?? entry)

      for (const entry of remoteEntries) {
        if (!next.some((currentEntry) => currentEntry.id === entry.id)) {
          next.push(entry)
        }
      }
      return next
    })
  })

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reconcileEntries(initialEntries)
  }, [initialEntries])

  const handleAdd = async () => {
    if (!newText.trim()) return
    setAdding(true)
    setError(null)
    const result = await createWishlistEntry(newText.trim(), newNotes.trim() || null)
    setAdding(false)
    if (result.success) {
      setEntries((prev) => prev.some((entry) => entry.id === result.data.id) ? prev : [...prev, result.data])
      setNewText('')
      setNewNotes('')
    } else setError(result.error)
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
      } else setError(result.error)
    })
  }

  const handleEditStart = (entry: WishlistEntry) => {
    setEditingId(entry.id)
    setEditText(entry.text)
    setEditNotes(entry.notes ?? '')
    setEditVersion(entry.updated_at)
    setError(null)
  }

  const handleEditCancel = () => {
    setEditingId(null)
    setEditText('')
    setEditNotes('')
    setError(null)
  }

  const handleEditSave = async (entryId: string) => {
    if (!editText.trim()) return
    setSaving(true)
    const result = await updateWishlistEntry(entryId, {
      text: editText.trim(),
      notes: editNotes.trim() || null,
    }, editVersion)
    setSaving(false)
    if (result.success) {
      setEntries((prev) =>
        prev.map((e) => (e.id === entryId ? result.data : e))
      )
      handleEditCancel()
    } else setError(result.error)
  }

  const handleEditKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, entryId: string) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void handleEditSave(entryId)
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      handleEditCancel()
    }
  }

  if (entries.length === 0 && !adding) {
    return (
      <div data-unsaved-edit={!!(newText || newNotes)} className="bg-white rounded-xl border border-gray-200 px-3 py-2 shadow-sm">
        <div className="mb-1.5">
          <SectionHeader title="Wishlist" count={0} />
        </div>
        {error ? <ErrorAlert message={error} compact /> : null}
        <form
          onSubmit={(e) => { e.preventDefault(); handleAdd() }}
          className="space-y-2 mt-2"
        >
          <input
            type="text"
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Wishlist item…"
            className="w-full border border-gray-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-400"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Add notes"
              className="flex-1 border border-gray-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-400"
            />
            <button
              type="submit"
              disabled={adding || !newText.trim()}
              className="px-3 py-1.5 text-sm bg-gray-800 text-white rounded-lg disabled:opacity-50 active:bg-gray-900"
            >
              Add
            </button>
          </div>
        </form>
      </div>
    )
  }

  return (
    <div data-unsaved-edit={!!(editingId || newText || newNotes)} className="bg-white rounded-xl border border-gray-200 px-3 py-2 shadow-sm">
      <div className="mb-1.5">
        <SectionHeader title="Wishlist" count={entries.length} />
      </div>

      <ul className="space-y-1">
        {entries.map((entry) => (
          <li key={entry.id}>
            {editingId === entry.id ? (
              <div className="space-y-2 p-2 bg-gray-50 rounded-lg border border-gray-200">
                <input
                  type="text"
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  onKeyDown={(e) => handleEditKeyDown(e, entry.id)}
                  autoFocus
                  className="w-full text-sm border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-gray-400"
                />
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  onKeyDown={(e) => handleEditKeyDown(e, entry.id)}
                  placeholder="Add notes"
                  className="w-full text-xs border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-gray-400 text-gray-500"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleEditSave(entry.id)}
                    disabled={saving || !editText.trim()}
                    className="flex-1 text-xs px-2 py-1 bg-gray-800 text-white rounded disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={handleEditCancel}
                    className="flex-1 text-xs px-2 py-1 border border-gray-200 text-gray-600 rounded hover:bg-gray-100"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <Link
                    href={route.purchaseNewFromWishlist(entry.text, entry.id, pathname)}
                    className="text-sm text-gray-700 truncate hover:underline block"
                  >
                    {entry.text}
                  </Link>
                  {entry.notes ? (
                    <p className="text-xs text-gray-400 truncate">
                      <LinkifiedText text={entry.notes} linkClassName="hover:underline" />
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEditStart(entry)}
                    className="text-xs text-gray-400 hover:text-gray-600 hover:underline focus:outline-none"
                    aria-label="Edit"
                  >
                    Edit
                  </button>
                  <span className="text-xs text-gray-300" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    className="text-xs text-gray-400 hover:text-red-500 hover:underline focus:outline-none"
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

      {error ? <ErrorAlert message={error} compact /> : null}

      <form
        onSubmit={(e) => { e.preventDefault(); handleAdd() }}
        className="space-y-2 mt-3"
      >
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Wishlist item…"
          className="w-full border border-gray-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-400"
        />
        <div className="flex gap-2">
          <input
            type="text"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            placeholder="Add notes"
            className="flex-1 border border-gray-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-400"
          />
          <button
            type="submit"
            disabled={adding || !newText.trim()}
            className="px-3 py-1.5 text-sm bg-gray-800 text-white rounded-lg disabled:opacity-50 active:bg-gray-900"
          >
            Add
          </button>
        </div>
      </form>
    </div>
  )
}
