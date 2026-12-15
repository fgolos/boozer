'use client'

import { useEffect, useEffectEvent, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import LinkifiedText, { splitLinkifiedText } from '@/components/LinkifiedText'
import SectionHeader from '@/components/SectionHeader'
import ErrorAlert from '@/components/ErrorAlert'
import { createWishlistEntry, deleteWishlistEntry, updateWishlistEntry } from '@/lib/actions/wishlist'
import type { WishlistEntry } from '@/lib/types'
import { route } from '@/lib/routes'

const WISHLIST_LIMIT = 10

type Props = {
  entries: WishlistEntry[]
}

function reconcileWishlistEntries(current: WishlistEntry[], remote: WishlistEntry[], editingId: string | null) {
  const edited = current.find((entry) => entry.id === editingId)
  const next = remote.map((entry) => entry.id === editingId && edited ? edited : entry)
  if (edited && !remote.some((entry) => entry.id === edited.id)) next.push(edited)
  return next
}

type AutoGrowingTextareaProps = {
  value: string
  onChange: (value: string) => void
  onKeyDown: React.KeyboardEventHandler<HTMLTextAreaElement>
  placeholder: string
  className?: string
  ariaLabel?: string
  disabled?: boolean
}

function AutoGrowingTextarea({
  value,
  onChange,
  onKeyDown,
  placeholder,
  className = '',
  ariaLabel,
  disabled,
}: AutoGrowingTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const textarea = ref.current
    if (!textarea) return

    const resize = () => {
      textarea.style.height = 'auto'
      textarea.style.overflowY = 'hidden'
      const styles = window.getComputedStyle(textarea)
      const lineHeight = Number.parseFloat(styles.lineHeight) || 20
      const paddingTop = Number.parseFloat(styles.paddingTop) || 0
      const paddingBottom = Number.parseFloat(styles.paddingBottom) || 0
      const borderTop = Number.parseFloat(styles.borderTopWidth) || 0
      const borderBottom = Number.parseFloat(styles.borderBottomWidth) || 0
      const borders = borderTop + borderBottom
      const chrome = paddingTop + paddingBottom + borders
      const minHeight = lineHeight + chrome
      const maxHeight = lineHeight * 12 + chrome
      const contentHeight = textarea.scrollHeight + borders

      textarea.style.height = `${Math.max(minHeight, Math.min(contentHeight, maxHeight))}px`
      textarea.style.overflowY = contentHeight > maxHeight ? 'auto' : 'hidden'
    }

    resize()
    let width = textarea.getBoundingClientRect().width
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      const nextWidth = textarea.getBoundingClientRect().width
      if (nextWidth !== width) {
        width = nextWidth
        resize()
      }
    })
    observer?.observe(textarea)
    return () => observer?.disconnect()
  }, [value])

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      rows={1}
      placeholder={placeholder}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`block w-full resize-none border border-gray-200 bg-white rounded-lg px-3 py-2 text-sm leading-5 text-gray-700 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-400 ${className}`}
    />
  )
}

function wishlistLinkText(url: string) {
  try {
    const parsed = new URL(url)
    const hostname = url.match(/^https?:\/\/(?:[^/?#]*@)?(\[[^\]]+\]|[^:/?#]+)(?::\d+)?(?:[/?#]|$)/i)?.[1] ?? parsed.hostname
    return hostname.replace(/^www\./i, '')
  } catch (error) {
    if (!(error instanceof TypeError)) throw error
    return url
  }
}

function WishlistNote({ entryId, notes }: { entryId: string; notes: string }) {
  const measureRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflowing, setOverflowing] = useState(false)
  const parts = splitLinkifiedText(notes.replace(/\s+/g, ' '))
  const firstUrlIndex = parts.findIndex((part) => part.isUrl)
  const linkClassName = 'underline decoration-gray-400 underline-offset-2 hover:text-gray-800 focus-visible:outline-2 focus-visible:outline-offset-2'

  useEffect(() => {
    const note = measureRef.current
    if (!note) return

    const measure = () => {
      const lineHeight = Number.parseFloat(window.getComputedStyle(note).lineHeight) || 16
      setOverflowing(note.scrollHeight > lineHeight + 1)
    }

    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(note)
    return () => observer?.disconnect()
  }, [notes])

  return (
    <div className="relative mt-1 min-w-0 text-xs leading-5 text-gray-500">
      <div
        ref={measureRef}
        aria-hidden="true"
        className="invisible pointer-events-none absolute inset-x-0 whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
      >
        <LinkifiedText text={notes} linkText={wishlistLinkText} />
      </div>
      <div className={`relative flow-root min-w-0 ${overflowing || expanded ? "before:float-right before:ml-1 before:h-5 before:w-14 before:content-['']" : ''}`}>
        <span
          id={`wishlist-note-${entryId}`}
          className={overflowing && !expanded && firstUrlIndex !== -1
            ? 'flex min-w-0 whitespace-nowrap'
            : `whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${expanded ? '' : 'line-clamp-1'}`}
        >
          {overflowing && !expanded && firstUrlIndex !== -1 ? (
            <>
              {firstUrlIndex > 0 ? (
                <span className="min-w-0 shrink truncate" style={{ whiteSpace: 'pre' }}>
                  {parts.slice(0, firstUrlIndex).map((part) => part.text).join('')}
                </span>
              ) : null}
              <a
                href={parts[firstUrlIndex].text}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={parts[firstUrlIndex].text}
                title={parts[firstUrlIndex].text}
                className={`shrink truncate [min-width:min(4rem,40%)] ${linkClassName}`}
              >
                {wishlistLinkText(parts[firstUrlIndex].text)}
              </a>
              <span className="min-w-0 flex-[1_1_0%] truncate" style={{ whiteSpace: 'pre' }}>
                {parts[firstUrlIndex + 1]?.isUrl === false ? parts[firstUrlIndex + 1].text : ''}
                {parts.slice(firstUrlIndex + 1).some((part) => part.isUrl) ? '…' : ''}
              </span>
            </>
          ) : (
            <LinkifiedText text={expanded ? notes : notes.replace(/\s+/g, ' ')} linkClassName={linkClassName} linkText={wishlistLinkText} />
          )}
        </span>
        {overflowing || expanded ? (
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            aria-expanded={expanded}
            aria-controls={`wishlist-note-${entryId}`}
            aria-label={expanded ? 'Show less of the notes' : 'Show more of the notes'}
            className="group absolute right-0 top-0 w-14 whitespace-nowrap text-right text-gray-400 hover:text-gray-600 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="group-hover:underline">{expanded ? 'Less' : 'More'}</span>
          </button>
        ) : null}
      </div>
    </div>
  )
}

export default function WishlistPanel({ entries: initialEntries }: Props) {
  const pathname = usePathname()
  const [entries, setEntries] = useState(initialEntries)
  const [newText, setNewText] = useState('')
  const [newNotes, setNewNotes] = useState('')
  const [adding, setAdding] = useState(false)
  const [, startTransition] = useTransition()
  const [editingId, setEditingId] = useState<string | null>(null)
  const editingIdRef = useRef<string | null>(null)
  const [editText, setEditText] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [editVersion, setEditVersion] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)

  const reconcileEntries = useEffectEvent((remoteEntries: WishlistEntry[]) => {
    setEntries((current) => reconcileWishlistEntries(current, remoteEntries, editingId))
  })

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reconcileEntries(initialEntries)
  }, [initialEntries])

  const handleAdd = async () => {
    if (adding || !newText.trim()) return
    setAdding(true)
    setError(null)
    const result = await createWishlistEntry(newText.trim(), newNotes.trim() || null)
    setAdding(false)
    if (result.success) {
      const activeEditingId = editingIdRef.current
      setEntries((prev) => reconcileWishlistEntries(prev, result.data, activeEditingId))
      setNewText('')
      setNewNotes('')
    } else {
      if ('saved' in result && result.saved) {
        setNewText('')
        setNewNotes('')
      }
      setError(result.error)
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
      } else setError(result.error)
    })
  }

  const handleEditStart = (entry: WishlistEntry) => {
    editingIdRef.current = entry.id
    setEditingId(entry.id)
    setEditText(entry.text)
    setEditNotes(entry.notes ?? '')
    setEditVersion(entry.updated_at)
    setError(null)
  }

  const handleEditCancel = () => {
    editingIdRef.current = null
    setEditingId(null)
    setEditText('')
    setEditNotes('')
    setError(null)
  }

  const handleEditSave = async (entryId: string) => {
    if (saving || !editText.trim()) return
    setSaving(true)
    const result = await updateWishlistEntry(entryId, {
      text: editText.trim(),
      notes: editNotes.trim() || null,
    }, editVersion)
    setSaving(false)
    if (result.success) {
      setEntries(result.data)
      handleEditCancel()
    } else {
      if ('saved' in result && result.saved) handleEditCancel()
      setError(result.error)
    }
  }

  const handleEditKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, entryId: string) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') {
      e.preventDefault()
      void handleEditSave(entryId)
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      handleEditCancel()
    }
  }

  const handleEditNotesKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, entryId: string) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      void handleEditSave(entryId)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      handleEditCancel()
    }
  }

  const handleNewNotesKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      if (newText.trim() && !adding) {
        void handleAdd()
      }
    }
  }

  const visibleEntries = entries.slice(0, WISHLIST_LIMIT)
  const editedEntry = entries.find((entry) => entry.id === editingId)
  if (editedEntry && !visibleEntries.some((entry) => entry.id === editedEntry.id)) {
    visibleEntries.push(editedEntry)
  }

  return (
    <div data-unsaved-edit={!!(editingId || newText || newNotes)} className="bg-white rounded-xl border border-gray-200 px-3 py-2 shadow-sm">
      <div className="mb-1.5">
        <SectionHeader title="Wishlist" count={visibleEntries.length} />
      </div>

      <ul className="space-y-1">
        {visibleEntries.map((entry) => (
          <li key={entry.id}>
            {editingId === entry.id ? (
              <div className="space-y-2 p-2 bg-gray-50 rounded-lg border border-gray-200">
                <input
                  type="text"
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  onKeyDown={(e) => handleEditKeyDown(e, entry.id)}
                  autoFocus
                  disabled={saving}
                  className="w-full text-sm border border-gray-200 rounded px-2 py-1 focus:outline-none focus:ring-2 focus:ring-gray-400"
                />
                <AutoGrowingTextarea
                  value={editNotes}
                  onChange={setEditNotes}
                  onKeyDown={(event) => handleEditNotesKeyDown(event, entry.id)}
                  placeholder="Add notes"
                  ariaLabel="Wishlist notes"
                  disabled={saving}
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
                    disabled={saving}
                    className="flex-1 text-xs px-2 py-1 border border-gray-200 text-gray-600 rounded hover:bg-gray-100 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2">
                <div className="min-w-0">
                  <Link
                    href={route.purchaseNewFromWishlist(entry.text, entry.id, pathname)}
                    className="text-sm font-normal text-gray-700 truncate hover:underline block"
                  >
                    {entry.text}
                  </Link>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEditStart(entry)}
                    disabled={saving}
                    className="text-xs text-gray-400 hover:text-gray-600 hover:underline focus:outline-none disabled:opacity-50"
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
                {entry.notes ? (
                  <div className="col-span-2 min-w-0">
                    <WishlistNote entryId={entry.id} notes={entry.notes} />
                  </div>
                ) : null}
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
          disabled={adding}
          placeholder="Wishlist item…"
          className="w-full border border-gray-200 bg-white rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-gray-400"
        />
        <div className="flex items-start gap-2">
          <AutoGrowingTextarea
            value={newNotes}
            onChange={setNewNotes}
            onKeyDown={handleNewNotesKeyDown}
            placeholder="Add notes"
            ariaLabel="New wishlist item notes"
            className="min-w-0 flex-1"
            disabled={adding}
          />
          <button
            type="submit"
            disabled={adding || !newText.trim()}
            className="shrink-0 border border-transparent px-3 py-2 text-sm leading-5 bg-gray-800 text-white rounded-lg disabled:opacity-50 active:bg-gray-900"
          >
            Add
          </button>
        </div>
      </form>
    </div>
  )
}
