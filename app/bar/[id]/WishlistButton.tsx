'use client'

import { useState } from 'react'
import { createWishlistEntry } from '@/lib/actions/wishlist'
import { Button } from '@/components/ui/Button'
import { InlineError } from '@/components/ui/States'

/** Adds the Item name to the Wishlist once; an existing entry with the same name shows as already listed. */
export default function WishlistButton({ name, listed }: { name: string; listed: boolean }) {
  const [done, setDone] = useState(listed)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (done) {
    return <p className="flex min-h-11 items-center justify-center text-sm font-semibold text-ink-muted">✓ On Wishlist</p>
  }

  return (
    <div>
      <Button variant="secondary" className="w-full" disabled={saving} onClick={async () => {
        if (saving) return
        setSaving(true)
        setError(null)
        const result = await createWishlistEntry(name).catch(() => ({ success: false as const, error: 'Could not confirm. Check the Wishlist on Home.' }))
        setSaving(false)
        if (result.success || 'saved' in result) setDone(true)
        else setError(result.error)
      }}>
        {saving ? 'Adding…' : 'Add to Wishlist'}
      </Button>
      {error && <InlineError message={error} className="mt-1" />}
    </div>
  )
}
