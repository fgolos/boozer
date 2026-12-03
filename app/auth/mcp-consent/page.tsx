import Image from 'next/image'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { GoogleLogin } from './google-login'
import { callbackMatches } from './redirect-check'
import { resolveTarget, type Target } from '../../../supabase/functions/boozer-mcp/security'

export const dynamic = 'force-dynamic'
const getTarget = () => resolveTarget(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.BOOZER_MCP_PROD_ENABLED === 'true' && process.env.VERCEL_ENV === 'production')
const validId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(id)

type Consent = { client_id: string; redirect_uri: string; resource: string; scope: string }

async function check(id: string) {
  const target = getTarget()
  if (!target || !validId(id)) return null
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data, error } = await supabase.rpc('boozer_mcp_consent_check', { p_authorization_id: id })
  if (error || !data || data.resource !== target.resource) return null
  return { supabase, consent: data as Consent }
}

function ConsentShell({ children, target }: { children: React.ReactNode; target: Target }) {
  return <main className="min-h-dvh bg-gray-50 px-4 py-10 sm:flex sm:items-center sm:justify-center dark:bg-slate-950 dark:text-slate-100">
    <section className="mx-auto w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-6 flex items-center gap-3">
        <Image src="/icons/icon-192.png" alt="Boozer" width={52} height={52} className="rounded-2xl"/>
        <div><p className="text-xl font-bold tracking-tight">Boozer</p><p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">{target.environment === 'dev' ? 'Development environment' : 'Production environment'}</p></div>
      </div>
      {children}
    </section>
  </main>
}

export default async function MCPConsent({ searchParams }: { searchParams: Promise<{ authorization_id?: string }> }) {
  const id = (await searchParams).authorization_id
  const target = getTarget()
  if (!target || !validId(id)) return <main className="p-6">Boozer MCP: invalid request or disabled.</main>
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return <ConsentShell target={target}><h1 className="text-2xl font-bold tracking-tight">Sign in to Boozer</h1><p className="mt-2 mb-6 text-sm text-slate-600 dark:text-slate-300">Sign in to your {target.environment === 'dev' ? 'DEV' : 'Production'} account before connecting ChatGPT.</p><GoogleLogin authorizationId={id}/></ConsentShell>
  const verified = await check(id)
  if (!verified) return <main className="p-6">Authorization denied. Verify the client configuration and resource.</main>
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
  return <ConsentShell target={target}>
    <h1 className="text-2xl font-bold tracking-tight">Connect ChatGPT</h1>
    <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">Give ChatGPT access to your Boozer {target.environment === 'dev' ? 'DEV' : 'Production'} account.</p>
    <div className="mt-5 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800">
      <span className="block text-xs text-slate-500 dark:text-slate-400">Signed in as</span>
      <span className="break-all font-medium">{user.email}</span>
    </div>
    <h2 className="mt-6 mb-3 text-sm font-semibold">This connection can</h2>
    <ul className="space-y-3 text-sm leading-6">
      <li className="flex gap-3"><span aria-hidden="true" className="font-bold text-indigo-600 dark:text-indigo-300">✓</span><span>Read your catalog, purchases, spending history and wishlist.</span></li>
      <li className="flex gap-3"><span aria-hidden="true" className="font-bold text-indigo-600 dark:text-indigo-300">✓</span><span>Create, revise, discard and commit import and management drafts.</span></li>
    </ul>
    <p className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm leading-5 text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950 dark:text-indigo-200">{target.environment === 'dev' ? 'DEV only. This connection cannot access Production.' : 'Production access. This connection can change your real Boozer data.'} Review each draft before confirming changes in ChatGPT.</p>
    <details className="mt-5 text-xs text-slate-500 dark:text-slate-400">
      <summary className="cursor-pointer font-medium">Technical details</summary>
      <dl className="mt-3 space-y-2 break-all"><dt className="font-semibold">Client</dt><dd>{details.client.name || 'ChatGPT'} ({consent.client_id})</dd><dt className="font-semibold">Resource</dt><dd>{consent.resource}</dd><dt className="font-semibold">Callback</dt><dd>{consent.redirect_uri}</dd><dt className="font-semibold">OAuth scopes</dt><dd>{consent.scope}</dd></dl>
    </details>
    <form action={decide} className="mt-6 flex flex-col gap-2">
      <button name="decision" value="approve" className="min-h-12 rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">Allow {target.environment === 'dev' ? 'DEV' : 'Production'} access</button>
      <button name="decision" value="deny" className="min-h-12 rounded-xl border border-slate-200 px-4 py-3 font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">Deny</button>
    </form>
  </ConsentShell>
}
