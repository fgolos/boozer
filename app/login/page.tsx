'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import ErrorAlert from '@/components/ErrorAlert'
import { authCallbackUrl } from '@/lib/auth-next'

const callbackUrl = () => authCallbackUrl(window.location.origin, new URLSearchParams(window.location.search).get('next'))

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState<'email' | 'google' | null>(null)

  const handleGoogleSignIn = async () => {
    setError(null)
    setLoading('google')

    try {
      const supabase = createClient()
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: callbackUrl(),
        },
      })

      if (error) {
        setError(error.message)
        setLoading(null)
      }
    } catch {
      setError('Google sign-in failed. Please try again or sign in with email.')
      setLoading(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email.trim()) {
      setError('Email is required.')
      return
    }
    setError(null)
    setLoading('email')

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: callbackUrl(),
      },
    })

    setLoading(null)
    if (error) {
      setError(error.message)
    } else {
      setSent(true)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="text-5xl mb-3">🍾</div>
          <h1 className="text-2xl font-bold text-gray-900">Sign in to Boozer</h1>
          <p className="text-sm text-gray-500 mt-1">
            Track your liquor &amp; wine purchases
          </p>
        </div>

        {sent ? (
          <div className="bg-green-50 border border-green-200 rounded-xl p-6 text-center">
            <div className="text-3xl mb-2">📬</div>
            <h2 className="font-semibold text-green-900 mb-1">Check your email</h2>
            <p className="text-sm text-green-700">
              We sent a magic link to <strong>{email}</strong>. Click it to sign in.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading !== null}
              className="w-full flex items-center justify-center gap-3 py-3 border border-gray-300 bg-white text-gray-800 rounded-xl font-semibold text-sm disabled:opacity-50 hover:bg-gray-50 transition-colors"
            >
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.2 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.79 7.18l7.73 6C44.4 38.03 46.98 31.9 46.98 24.55z" />
                <path fill="#FBBC05" d="M10.53 28.59A14.41 14.41 0 0 1 9.5 24c0-1.59.27-3.13.76-4.59l-7.7-6.19A23.9 23.9 0 0 0 0 24c0 3.87.93 7.52 2.56 10.78z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6C30.03 37.65 27.25 38.5 24 38.5c-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              {loading === 'google' ? 'Connecting…' : 'Continue with Google'}
            </button>
            <div className="flex items-center gap-3 text-xs text-gray-500">
              <span className="flex-1 border-t border-gray-200" />
              or sign in with email
              <span className="flex-1 border-t border-gray-200" />
            </div>
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Email address
              </label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {error && (
              <ErrorAlert message={error} />
            )}

            <button
              type="submit"
              disabled={loading !== null || !email}
              className="w-full py-3 bg-indigo-600 text-white rounded-xl font-semibold text-sm disabled:opacity-50 hover:bg-indigo-700 active:bg-indigo-800 transition-colors"
            >
              {loading === 'email' ? 'Sending…' : 'Send magic link'}
            </button>
            </form>
          </div>
        )}
      </div>
    </main>
  )
}
