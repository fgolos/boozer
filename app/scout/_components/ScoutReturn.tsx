'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { SCOUT_OPENED_IN_APP, takeSessionValue } from '@/components/ScoutLink'
import { safeNext } from '@/lib/auth-next'
import { returnLabel } from '@/lib/scout-ui/navigation'

/**
 * The header's way back to where Scout was opened. After an in-app arrival it goes back through
 * history, restoring the origin's scroll position; otherwise it links to the origin. A direct visit
 * without an origin shows nothing.
 */
export default function ScoutReturn() {
  const router = useRouter()
  const params = useSearchParams()
  const returnParam = params.get('returnTo')
  const returnTo = returnParam ? safeNext(returnParam, '/') : null
  // Fixed on arrival: later searches may drop the wish from the URL, but the origin stays the same.
  const [label] = useState(() => returnLabel(returnTo, params.has('wish')))
  const openedInApp = useRef(false)

  useEffect(() => {
    if (takeSessionValue(SCOUT_OPENED_IN_APP) === '1') openedInApp.current = true
  }, [])

  if (!returnTo || !label) return null
  return (
    <Link
      href={returnTo}
      aria-label={`Back to ${label}`}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        if (openedInApp.current && window.history.length > 1) {
          event.preventDefault()
          router.back()
        }
      }}
      className="-ml-1.5 flex min-h-11 shrink-0 items-center rounded-lg px-1.5 text-sm font-medium text-indigo-700 hover:text-indigo-900 focus-visible:outline-2 focus-visible:outline-indigo-600"
    >
      <span aria-hidden="true" className="mr-1 text-lg leading-none">‹</span>
      {label}
    </Link>
  )
}
