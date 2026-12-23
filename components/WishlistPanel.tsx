'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import LinkifiedText, { splitLinkifiedText } from '@/components/LinkifiedText'
import ErrorAlert from '@/components/ErrorAlert'
import ScoutLink from '@/components/ScoutLink'
import { createWishlistEntry, deleteWishlistEntry, updateWishlistEntry } from '@/lib/actions/wishlist'
import type { WishlistEntry } from '@/lib/types'
import { route } from '@/lib/routes'

type Props = {
  entries: WishlistEntry[]
}

function Chevron({ expanded }: { expanded: boolean }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      className={`pointer-events-none shrink-0 ${expanded ? 'rotate-180 text-indigo-600' : 'text-gray-500'}`}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

type AutoGrowingTextareaProps = {
  value: string
  onChange: (value: string) => void
  autoFocus: boolean
  ariaLabel: string
  disabled?: boolean
}

function AutoGrowingTextarea({
  value,
  onChange,
  autoFocus,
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
      autoFocus={autoFocus}
      rows={1}
      placeholder="Add notes"
      aria-label={ariaLabel}
      disabled={disabled}
      className="block min-h-11 w-full resize-none rounded-lg border border-gray-300 px-3 py-2 text-base leading-5 text-gray-700 focus:outline-2 focus:outline-indigo-600"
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

const linkStyle = "relative z-10 text-indigo-700 underline underline-offset-2 after:content-['↗'] after:ml-0.5 after:text-xs focus-visible:outline-2"

function WishlistNoteLine({ line, preview = false }: { line: string; preview?: boolean }) {
  // Only emphasize a price already at the start. Never infer an offer from the rest of the note.
  const price = line.match(/^\d+(?:[.,]\d{1,2})?\s?€(?=\s|$)/)?.[0]
  let text = line.slice(price?.length ?? 0)
  if (preview) {
    const parts = splitLinkifiedText(text)
    const firstLink = parts.findIndex((part) => part.isUrl)
    if (firstLink !== -1 && parts.length > firstLink + 2) {
      text = parts.slice(0, firstLink + 2).map((part) => part.text).join('') + '…'
    }
  }

  return (
    <div className={`min-h-5 text-sm leading-5 text-gray-600 ${preview
      ? 'flex items-center whitespace-pre [&>span]:overflow-hidden [&>span]:text-ellipsis [&>a+span]:flex-1'
      : 'whitespace-pre-wrap [overflow-wrap:anywhere]'}`}
    >
      {price && <strong className="shrink-0 max-w-1/2 overflow-hidden font-semibold text-gray-800">{price}</strong>}
      <LinkifiedText
        text={text}
        linkText={wishlistLinkText}
        linkClassName={`${linkStyle} ${preview
          ? '-mt-1 -mb-3 min-h-11 min-w-0 max-w-1/2 shrink-0 truncate pt-2 pb-4'
          : 'inline-block max-w-full align-bottom leading-6'}`}
      />
    </div>
  )
}

type FormProps = {
  entry?: WishlistEntry
  /** Prefilled values for a new entry, or replacement values for `entry`. */
  initial?: { text: string; notes: string | null }
  saving: boolean
  disabled: boolean
  /** Always offer Cancel, also for a new entry. */
  cancelable?: boolean
  submitLabel?: string
  onSave: (text: string, notes: string | null) => void
  onCancel: () => void
}

export function WishlistForm({ entry, initial, saving, disabled, cancelable = !!entry, submitLabel, onSave, onCancel }: FormProps) {
  const [text, setText] = useState(initial?.text ?? entry?.text ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? entry?.notes ?? '')
  const [showNotes, setShowNotes] = useState(!!entry || !!initial?.notes)

  return (
    <form
      className="space-y-2 px-3 pb-3"
      data-unsaved-edit={!!(entry || text || notes)}
      onSubmit={(event) => {
        event.preventDefault()
        if (!disabled && text.trim()) onSave(text.trim(), notes.trim() || null)
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || saving) return
        if (event.key === 'Escape') {
          event.preventDefault()
          onCancel()
        } else if (event.key === 'Enter' && event.target instanceof HTMLTextAreaElement && (event.ctrlKey || event.metaKey)) {
          event.preventDefault()
          event.currentTarget.requestSubmit()
        }
      }}
    >
      <input
        autoFocus
        aria-label={entry ? 'Wishlist item name' : 'New wishlist item'}
        placeholder="Wishlist item…"
        value={text}
        onChange={(event) => setText(event.target.value)}
        disabled={saving}
        className="min-h-11 w-full rounded-lg border border-gray-300 px-3 text-base focus:outline-2 focus:outline-indigo-600"
      />
      {showNotes && (
        <AutoGrowingTextarea
          autoFocus={!entry}
          value={notes}
          onChange={setNotes}
          ariaLabel={entry ? 'Wishlist notes' : 'New wishlist item notes'}
          disabled={saving}
        />
      )}
      <div className="flex justify-between gap-3 text-sm font-semibold">
        {!showNotes && (
          <button type="button" disabled={saving} onClick={() => setShowNotes(true)} className="min-h-11 text-gray-600">
            + Add notes
          </button>
        )}
        <button
          type="submit"
          disabled={disabled || !text.trim()}
          className={`min-h-11 rounded-xl bg-indigo-600 px-5 text-white disabled:opacity-50 ${showNotes ? 'flex-1' : ''}`}
        >
          {saving ? 'Saving…' : submitLabel ?? (entry ? 'Save' : 'Add')}
        </button>
        {cancelable && (
          <button type="button" disabled={saving} onClick={onCancel} className="min-h-11 rounded-xl border border-gray-300 px-4 text-gray-700">
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

type RowProps = {
  entry: WishlistEntry
  canEdit: boolean
  busy: boolean
  onEdit: () => void
  onDelete: () => void
  error?: string
  children: React.ReactNode
}

// Expanded rows survive in-app navigation, e.g. returning from Scout, but not a reload. Being empty on
// a fresh load, the first render always matches the server's.
const expandedRows = new Set<string>()

export function forgetExpandedWishes() {
  expandedRows.clear()
}

function WishlistRow({ entry, canEdit, busy, onEdit, onDelete, error, children }: RowProps) {
  const pathname = usePathname()
  const [expanded, setExpandedState] = useState(() => expandedRows.has(entry.id))
  const setExpanded = (next: boolean) => {
    if (next) expandedRows.add(entry.id)
    else expandedRows.delete(entry.id)
    setExpandedState(next)
  }
  const [summary, ...details] = entry.notes?.split(/\r\n?|\n/, expanded ? undefined : 1) ?? []
  const titleId = `wishlist-title-${entry.id}`
  const detailsId = `wishlist-details-${entry.id}`

  return (
    <li className={`border-t border-gray-100 last:rounded-b-xl ${expanded ? 'bg-indigo-50/50' : ''}`}>
      {children ? <div className="pt-3">{children}</div> : (
        <>
          <div className="relative flex min-h-13 items-center justify-between gap-2 px-3.5 py-3">
            <button
              type="button"
              autoFocus={expanded}
              aria-labelledby={titleId}
              aria-expanded={expanded}
              aria-controls={detailsId}
              onClick={() => setExpanded(!expanded)}
              className="absolute inset-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div id={titleId} aria-hidden="true" className="text-base leading-5 font-medium [overflow-wrap:anywhere]">
                {entry.text}
              </div>
              {summary && <WishlistNoteLine line={summary} preview={!expanded} />}
            </div>
            <Chevron expanded={expanded} />
          </div>
          <div id={detailsId} hidden={!expanded} className="px-3.5 pb-1 text-sm">
            {expanded && (
              <>
                {details.length > 0 && (
                  <div className="mb-4">
                    {details.map((line, index) => <WishlistNoteLine key={index} line={line} />)}
                  </div>
                )}
                <Link
                  href={route.purchaseNewFromWishlist(entry.text, entry.id, pathname)}
                  aria-label={`Record purchase of ${entry.text}`}
                  className="flex min-h-11 items-center justify-center rounded-xl bg-indigo-600 font-semibold text-white active:bg-indigo-800"
                >
                  Record purchase
                </Link>
                <div className="mt-1 flex justify-between font-medium">
                  <button
                    type="button"
                    onClick={onEdit}
                    disabled={!canEdit}
                    aria-label={`Edit ${entry.text}`}
                    className="min-h-11 min-w-11 px-2 text-gray-700 disabled:opacity-50"
                  >
                    Edit
                  </button>
                  <ScoutLink
                    href={route.scout(entry.text, { wish: entry.id, returnTo: pathname })}
                    aria-label={`Search retailers for ${entry.text} in Scout`}
                    className="flex min-h-11 min-w-11 items-center px-2 text-indigo-700"
                  >
                    Find prices
                  </ScoutLink>
                  <button
                    type="button"
                    onClick={onDelete}
                    disabled={busy}
                    aria-label={`Delete ${entry.text}`}
                    className="min-h-11 min-w-11 px-2 text-red-700 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}
      {error && <ErrorAlert message={error} className="mx-3 mb-3" />}
    </li>
  )
}

export default function WishlistPanel({ entries: initialEntries }: Props) {
  const [entries, setEntries] = useState(initialEntries)
  const [previousEntries, setPreviousEntries] = useState(initialEntries)
  const [expanded, setExpanded] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [editing, setEditing] = useState<WishlistEntry | null>(null)
  const [pending, setPending] = useState<'add' | 'edit' | 'delete' | null>(null)
  const [error, setError] = useState<{ id?: string; message: string } | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)

  if (initialEntries !== previousEntries) {
    setPreviousEntries(initialEntries)
    setEntries(initialEntries)
  }

  // Keep an active draft and its version even if a refresh removed the row.
  const visible = editing && !entries.some((entry) => entry.id === editing.id) ? [...entries, editing] : entries

  const closeForm = (entry?: WishlistEntry) => {
    if (entry) setEditing(null)
    else setShowAdd(false)
    setError(null)
  }

  const save = async (text: string, notes: string | null, entry?: WishlistEntry) => {
    setPending(entry ? 'edit' : 'add')
    setError(null)
    const result = entry
      ? await updateWishlistEntry(entry.id, { text, notes }, entry.updated_at)
      : await createWishlistEntry(text, notes)
    setPending(null)
    if (result.success) {
      setEntries(result.data)
      closeForm(entry)
    } else {
      if ('saved' in result && result.saved) closeForm(entry)
      setError({ id: entry?.id, message: result.error })
    }
  }

  const remove = async (entry: WishlistEntry) => {
    if (!window.confirm(`Delete wishlist item "${entry.text}"?`)) return
    setPending('delete')
    setError(null)
    const result = await deleteWishlistEntry(entry.id)
    setPending(null)
    if (result.success) setEntries((current) => current.filter((item) => item.id !== entry.id))
    else setError({ id: entry.id, message: result.error })
  }

  const form = (entry?: WishlistEntry) => (
    <WishlistForm
      entry={entry}
      saving={pending === (entry ? 'edit' : 'add')}
      disabled={pending !== null}
      onSave={(text, notes) => save(text, notes, entry)}
      onCancel={() => {
        closeForm(entry)
        if (!entry) addButton.current?.focus()
      }}
    />
  )

  return (
    <section className="rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="flex items-center">
        <h2 className="flex-1">
          <button
            type="button"
            className="flex min-h-12 w-full items-center gap-2 rounded-xl px-3.5 text-base font-semibold"
            aria-expanded={expanded}
            aria-controls="wishlist-content"
            onClick={() => setExpanded(!expanded)}
          >
            Wishlist{' '}
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{visible.length}</span>
            <Chevron expanded={expanded} />
          </button>
        </h2>
        <button
          ref={addButton}
          type="button"
          className="min-h-12 rounded-xl px-3.5 text-sm font-semibold text-indigo-700 disabled:opacity-50"
          aria-label={expanded && showAdd ? 'Cancel adding wishlist item' : 'Add wishlist item'}
          aria-expanded={expanded && showAdd}
          disabled={pending === 'add'}
          onClick={() => {
            if (expanded && showAdd) closeForm()
            else {
              setExpanded(true)
              setShowAdd(true)
            }
          }}
        >
          {expanded && showAdd ? 'Cancel' : '+ Add'}
        </button>
      </div>
      <div id="wishlist-content" hidden={!expanded}>
        {showAdd && form()}
        {error && !error.id && <ErrorAlert message={error.message} className="mx-3 mb-3" />}
        <ul>
          {visible.map((entry) => (
            <WishlistRow
              key={entry.id}
              entry={entry}
              canEdit={!editing && pending !== 'delete'}
              busy={pending !== null}
              onEdit={() => { setEditing(entry); setError(null) }}
              onDelete={() => remove(entry)}
              error={error?.id === entry.id ? error.message : undefined}
            >
              {editing?.id === entry.id && form(editing)}
            </WishlistRow>
          ))}
        </ul>
      </div>
    </section>
  )
}
