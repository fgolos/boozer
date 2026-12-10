'use client'

import { useState } from 'react'
import { purchaseEnvironment, purchaseUrl } from '@/lib/mcp/purchase-links'

export default function CopyPurchaseLink({ id }: { id: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')
  const environment = purchaseEnvironment(process.env.NEXT_PUBLIC_NEON_DATA_API_URL, process.env.NEXT_PUBLIC_NEON_PROD_DATA_API_URL)
  const url = environment && purchaseUrl(environment, id)
  if (!url) return null

  async function copy() {
    try {
      if (!url) return
      await navigator.clipboard.writeText(url)
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }

  return (
    <span className="inline-flex max-w-full items-center gap-1 flex-wrap">
      <button type="button" className="text-indigo-500 hover:underline" onClick={copy} aria-label="Copy purchase link">Copy link</button>
      {status === 'copied' && <span role="status">Copied</span>}
      {status === 'manual' && <input className="w-full min-w-0 border rounded px-1" aria-label="Purchase link" readOnly value={url} onFocus={event => event.currentTarget.select()} />}
    </span>
  )
}
