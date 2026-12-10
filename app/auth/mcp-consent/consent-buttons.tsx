'use client'

import { useState } from 'react'
import { authClient } from '@/lib/neon/client'

export function ConsentButtons() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decide(accept: boolean) {
    setLoading(true)
    setError(null)
    try {
      const result = await authClient.oauth2.consent({ accept })
      if (result.error) {
        setError(result.error.message || 'Authorization failed.')
        setLoading(false)
      }
    } catch {
      setError('Authorization failed. Please try again.')
      setLoading(false)
    }
  }

  return <div className="mt-6 flex flex-col gap-2">
    <button type="button" disabled={loading} onClick={() => decide(true)} className="min-h-12 rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white disabled:opacity-50">Allow access</button>
    <button type="button" disabled={loading} onClick={() => decide(false)} className="min-h-12 rounded-xl border border-slate-200 px-4 py-3 font-medium disabled:opacity-50">Deny</button>
    {error && <p role="alert">{error}</p>}
  </div>
}
