'use client'

import { useMemo, useState } from 'react'
import ErrorAlert from '@/components/ErrorAlert'
import { WishlistForm } from '@/components/WishlistPanel'
import { createWishlistEntry, updateWishlistEntry } from '@/lib/actions/wishlist'
import type { WishlistEntry } from '@/lib/types'
import type { Offer } from '@/lib/scout/types'
import { appendNote, findDuplicateWishes, offerNoteLines, wishTextFromQuery } from '@/lib/scout-ui/wishlist-prefill'

type Props = {
  offer: Offer
  /** When Scout fetched the offer's source (kept from the original fetch on a cache hit). */
  observedAt: string | undefined
  query: string
  wishes: WishlistEntry[]
  fromWishId: string | null
  onSaved: (entries: WishlistEntry[], text: string) => void
  onClose: () => void
}

/**
 * Prefilled, editable Wishlist form below an offer. Nothing is written until Save; when the
 * offer may already be wished for, the user chooses between adding to that wish and a new one.
 */
export default function WishlistAction({ offer, observedAt, query, wishes, fromWishId, onSaved, onClose }: Props) {
  const duplicates = useMemo(() => findDuplicateWishes(wishes, query, offer.title, fromWishId), [wishes, query, offer.title, fromWishId])
  const [target, setTarget] = useState<WishlistEntry | null | undefined>(duplicates.length > 0 ? undefined : null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const wishText = target?.text ?? wishTextFromQuery(query)
  const lines = useMemo(() => offerNoteLines(offer, wishText, observedAt), [offer, wishText, observedAt])

  async function save(text: string, notes: string | null) {
    setSaving(true)
    setError(null)
    const result = target
      ? await updateWishlistEntry(target.id, { text, notes }, target.updated_at)
      : await createWishlistEntry(text, notes)
    setSaving(false)
    if (result.success) onSaved(result.data, text)
    // Saved, but the refreshed list failed to load; the next page load shows it.
    else if ('saved' in result && result.saved) onSaved(wishes, text)
    else setError(result.error)
  }

  return (
    <div className="mt-2 rounded-xl border border-indigo-100 bg-indigo-50/40 pt-3">
      {target === undefined ? (
        <div className="space-y-2 px-3 pb-3">
          <p className="text-sm font-medium text-gray-800">Already on your Wishlist?</p>
          <ul className="space-y-1.5">
            {duplicates.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => setTarget(entry)}
                  className="flex min-h-11 w-full items-center rounded-lg border border-gray-200 bg-white px-3 text-left text-sm text-gray-800 hover:bg-gray-50"
                >
                  <span className="min-w-0 truncate">Add to “{entry.text}”</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="flex justify-between gap-3 text-sm font-semibold">
            <button type="button" onClick={() => setTarget(null)} className="min-h-11 rounded-xl border border-gray-300 bg-white px-4 text-gray-700">
              New wish
            </button>
            <button type="button" onClick={onClose} className="min-h-11 px-4 text-gray-600">Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <p className="px-3 pb-2 text-xs text-gray-600">
            {target ? <>Adding this offer to “{target.text}”. Existing notes stay unchanged.</> : 'New Wishlist item'}
          </p>
          <WishlistForm
            key={target?.id ?? 'new'}
            entry={target ?? undefined}
            initial={{ text: wishText, notes: target ? appendNote(target.notes, lines) : lines.join('\n') }}
            saving={saving}
            disabled={saving}
            cancelable
            submitLabel="Save"
            onSave={save}
            onCancel={onClose}
          />
          {error && <ErrorAlert message={error} compact className="mx-3 mb-3" />}
        </>
      )}
    </div>
  )
}
