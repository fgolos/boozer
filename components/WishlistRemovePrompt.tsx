'use client'

import { useState } from 'react'
import { deleteWishlistEntry } from '@/lib/actions/wishlist'
import { useRouter } from 'next/navigation'

type Props = {
  wishlistId: string
  wishlistText: string
}

export default function WishlistRemovePrompt({ wishlistId, wishlistText }: Props) {
  const [removing, setRemoving] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const router = useRouter()

  if (dismissed) return null

  const handleYes = async () => {
    setRemoving(true)
    await deleteWishlistEntry(wishlistId)
    setDismissed(true)
    router.refresh()
  }

  return (
    <div className="fixed inset-x-0 bottom-20 mx-auto max-w-lg px-4 z-50">
      <div className="bg-white border border-amber-300 rounded-xl shadow-lg p-4">
        <p className="text-sm text-gray-800 mb-3">
          Purchase saved! Remove{' '}
          <strong className="font-semibold">&quot;{wishlistText}&quot;</strong> from your
          wishlist?
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleYes}
            disabled={removing}
            className="flex-1 py-2 bg-amber-500 text-white text-sm rounded-lg disabled:opacity-50 hover:bg-amber-600"
          >
            {removing ? 'Removing…' : 'Yes, remove'}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="flex-1 py-2 border border-gray-200 text-gray-600 text-sm rounded-lg hover:bg-gray-50"
          >
            No, keep it
          </button>
        </div>
      </div>
    </div>
  )
}
