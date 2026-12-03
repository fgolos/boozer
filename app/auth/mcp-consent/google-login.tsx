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
  return <><button type="button" onClick={login} className="rounded-lg border px-4 py-2">Continue with Google</button><p role="status">{message}</p></>
}
