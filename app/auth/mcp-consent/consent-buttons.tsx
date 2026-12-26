'use client'

import { useState } from 'react'
import { authClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/Button'
import { InlineError } from '@/components/ui/States'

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

  return <div className="flex flex-col gap-2">
    <Button disabled={loading} onClick={() => decide(true)}>Allow access</Button>
    <Button variant="secondary" disabled={loading} onClick={() => decide(false)}>Deny</Button>
    {error && <InlineError message={error} />}
  </div>
}
