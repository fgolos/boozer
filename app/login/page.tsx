'use client'

import { useState } from 'react'
import { authClient } from '@/lib/neon/client'
import { Button } from '@/components/ui/Button'
import { InlineError } from '@/components/ui/States'
import { safeNext } from '@/lib/auth-next'

const callbackUrl = () => new URL(safeNext(new URLSearchParams(window.location.search).get('next')), window.location.origin).toString()

export default function LoginPage() {
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleGoogleSignIn = async () => {
    setError(null)
    setLoading(true)

    try {
      const { error } = await authClient.signIn.social({
        provider: 'google',
        callbackURL: callbackUrl(),
      })

      if (error) {
        setError(error.message || 'Google sign-in failed. Please try again.')
        setLoading(false)
      }
    } catch {
      setError('Google sign-in failed. Please try again.')
      setLoading(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <div aria-hidden="true" className="mb-3 text-5xl">🍾</div>
          <h1 className="text-lg font-bold text-ink">Sign in to Boozer</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Track your liquor &amp; wine purchases
          </p>
        </div>

        <div className="space-y-3">
            <Button variant="secondary" onClick={handleGoogleSignIn} disabled={loading} className="w-full">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.2 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.79 7.18l7.73 6C44.4 38.03 46.98 31.9 46.98 24.55z" />
                <path fill="#FBBC05" d="M10.53 28.59A14.41 14.41 0 0 1 9.5 24c0-1.59.27-3.13.76-4.59l-7.7-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6C30.03 37.65 27.25 38.5 24 38.5c-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              {loading ? 'Connecting…' : 'Continue with Google'}
            </Button>
            {error && <InlineError message={error} />}
        </div>
      </div>
    </main>
  )
}
