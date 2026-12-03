'use client'
import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function GoogleLogin({ authorizationId }: { authorizationId: string }) {
  const [message,setMessage] = useState('')
  async function login() {
    setMessage('Connecting…')
    const callback = new URL('/auth/callback', window.location.origin)
    callback.searchParams.set('next', '/auth/mcp-consent?authorization_id=' + encodeURIComponent(authorizationId))
    const { error } = await createClient().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callback.toString() } })
    if (error) setMessage('Sign-in failed. Try again.')
  }
  return <><button type="button" onClick={login} className="w-full min-h-12 rounded-xl border border-slate-200 px-4 py-3 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">Continue with Google</button><p role="status">{message}</p></>
}
