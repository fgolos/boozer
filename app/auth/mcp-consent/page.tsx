import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { GoogleLogin } from './google-login'
import { callbackMatches } from './redirect-check'

export const dynamic = 'force-dynamic'
const DEV = 'https://frkiqzufgtcmruycajkp.supabase.co'
const RESOURCE = DEV + '/functions/v1/boozer-mcp'
const validId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(id)

type Consent = { client_id: string; redirect_uri: string; resource: string; scope: string }

async function check(id: string) {
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== DEV || !validId(id)) return null
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data, error } = await supabase.rpc('boozer_mcp_consent_check', { p_authorization_id: id })
  if (error || !data || data.resource !== RESOURCE) return null
  return { supabase, consent: data as Consent }
}

export default async function MCPConsent({ searchParams }: { searchParams: Promise<{ authorization_id?: string }> }) {
  const id = (await searchParams).authorization_id
  if (process.env.NEXT_PUBLIC_SUPABASE_URL !== DEV || !validId(id)) return <main className="p-6">Boozer DEV MCP: invalid request or disabled.</main>
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return <main className="mx-auto max-w-md space-y-4 p-6"><h1 className="text-xl font-bold">Sign in to Boozer DEV</h1><p>Sign in before authorizing ChatGPT.</p><GoogleLogin authorizationId={id}/></main>
  const verified = await check(id)
  if (!verified) return <main className="p-6">Authorization denied. Verify the DEV client configuration and resource.</main>
  const { consent } = verified
  const { data: details, error } = await supabase.auth.oauth.getAuthorizationDetails(id)
  if (error || !details) return <main className="p-6">Unable to load authorization request.</main>
  if (!('authorization_id' in details)) {
    if (callbackMatches(details.redirect_url, consent.redirect_uri)) redirect(details.redirect_url)
    return <main className="p-6">Invalid OAuth callback.</main>
  }
  if (details.client.id !== consent.client_id || details.redirect_uri !== consent.redirect_uri) return <main className="p-6">Invalid OAuth client.</main>

  async function decide(form: FormData) {
    'use server'
    const decision = form.get('decision')
    if (decision !== 'approve' && decision !== 'deny') throw new Error('Invalid decision')
    const verified = await check(id as string)
    if (!verified) throw new Error('Authorization denied')
    const { supabase, consent } = verified
    const response = decision === 'approve'
      ? await supabase.auth.oauth.approveAuthorization(id as string)
      : await supabase.auth.oauth.denyAuthorization(id as string)
    if (response.error || !response.data || !callbackMatches(response.data.redirect_url, consent.redirect_uri)) throw new Error('Authorization failed')
    redirect(response.data.redirect_url)
  }
  return <main className="mx-auto max-w-md space-y-4 p-6">
    <h1 className="text-xl font-bold">Connect ChatGPT to Boozer DEV</h1>
    <p>Signed in as {user.email}</p>
    <p>Allow the registered ChatGPT client to read your DEV catalog, purchases and wishlist, and create, revise, discard or commit DEV drafts. This never grants access to Production.</p>
    <dl className="break-all space-y-2 text-sm"><dt className="font-semibold">Client</dt><dd>{details.client.name || 'ChatGPT'} ({consent.client_id})</dd><dt className="font-semibold">Resource</dt><dd>{consent.resource}</dd><dt className="font-semibold">Callback</dt><dd>{consent.redirect_uri}</dd><dt className="font-semibold">OAuth scopes</dt><dd>{consent.scope}</dd></dl>
    <form action={decide} className="flex gap-3"><button name="decision" value="approve" className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white">Allow DEV access</button><button name="decision" value="deny" className="rounded-lg border px-4 py-2">Deny</button></form>
  </main>
}
