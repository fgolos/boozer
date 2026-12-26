'use client'

import { useEffect, useRef, useState } from 'react'
import { authClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/Button'
import { InlineError, Notice } from '@/components/ui/States'

export default function McpLogin() {
  const { data: session, isPending } = authClient.useSession()
  const [message, setMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const continuing = useRef(false)

  useEffect(() => {
    if (!session?.user || continuing.current) return
    continuing.current = true
    authClient.oauth2.continue({ selected: true }).then(({ error }) => {
      if (error) setMessage(error.message || 'Unable to continue the authorization request.')
    }).catch(() => setMessage('Unable to continue the authorization request.'))
  }, [session])

  async function signIn() {
    setMessage(null)
    setLoading(true)
    try {
      const { error } = await authClient.signIn.social({ provider: 'google', callbackURL: window.location.href })
      if (error) {
        setMessage(error.message || 'Google sign-in failed.')
        setLoading(false)
      }
    } catch {
      setMessage('Google sign-in failed. Please try again.')
      setLoading(false)
    }
  }

  return <main className="flex min-h-screen items-center justify-center px-4">
    <div className="w-full max-w-sm space-y-4">
      <h1 className="text-lg font-bold">Sign in to connect Boozer</h1>
      {session?.user ? (!message && <Notice role="status">Continuing authorization…</Notice>) :
        <Button variant="secondary" disabled={isPending || loading} onClick={signIn} className="w-full">
          {loading ? 'Connecting…' : 'Continue with Google'}
        </Button>}
      {message && <InlineError message={message} />}
    </div>
  </main>
}
