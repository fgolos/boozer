'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { InlineError } from '@/components/ui/States'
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
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => {
    form.current?.scrollIntoView?.({ block: 'nearest' })
  }, [target])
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
    <div ref={form} className="scroll-mt-14 scroll-mb-[calc(4.5rem+env(safe-area-inset-bottom))] rounded-xl border border-brand-line bg-brand-soft/40 pt-3">
      {target === undefined ? (
        <div className="space-y-2 px-3 pb-3">
          <p className="text-sm font-medium text-ink">Already on your Wishlist?</p>
          <ul className="space-y-1.5">
            {duplicates.map((entry) => (
              <li key={entry.id}>
                <Button variant="secondary"
                  onClick={() => setTarget(entry)}
                  className="w-full justify-start text-left"
                >
                  <span className="min-w-0 truncate">Add to “{entry.text}”</span>
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex justify-between gap-3 text-sm font-semibold">
            <Button variant="secondary" onClick={() => setTarget(null)}>
              New wish
            </Button>
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
          </div>
        </div>
      ) : (
        <>
          <p className="px-3 pb-2 text-sm text-ink-muted wrap-anywhere">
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
          {error && <InlineError message={error} className="mx-3 mb-3" />}
        </>
      )}
    </div>
  )
}
