'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createDataRevisionPoller } from '@/lib/data-revision-poller'

export default function DataRevisionRefresh({ initialRevision }: { initialRevision: number | null }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  useEffect(() => {
    let refreshPending = false
    const refreshWhenSafe = () => {
      if (!refreshPending || document.querySelector('[data-unsaved-edit="true"]')) return
      refreshPending = false
      setPending(false)
      router.refresh()
    }
    const observer = new MutationObserver(refreshWhenSafe)
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-unsaved-edit'], childList: true, subtree: true })

    const stop = createDataRevisionPoller({
      initialRevision,
      fetchRevision: async (signal) => {
        const response = await fetch('/api/data-revision', {
          cache: 'no-store',
          credentials: 'same-origin',
          signal,
        })
        if (!response.ok) throw new Error(`Revision request failed: ${response.status}`)
        const body = await response.json() as { revision?: unknown }
        if (typeof body.revision !== 'number' || !Number.isSafeInteger(body.revision)) {
          throw new Error('Invalid revision response')
        }
        return body.revision
      },
      onRevisionChange: () => {
        window.dispatchEvent(new Event('boozer:data-revision'))
        refreshPending = true
        if (document.querySelector('[data-unsaved-edit="true"]')) setPending(true)
        else refreshWhenSafe()
      },
      documentRef: document,
      windowRef: window,
    })
    return () => {
      stop()
      observer.disconnect()
    }
  }, [router, initialRevision])

  return pending ? (
    <div role="status" className="bg-amber-100 px-4 py-2 text-sm text-amber-900">
      Data changed elsewhere. Finish or cancel your edits to see the latest changes.
    </div>
  ) : null
}
