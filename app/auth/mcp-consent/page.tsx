import Image from 'next/image'
import { getUser } from '@/lib/neon/server'
import { resolveTarget } from '@/lib/mcp/security'
import { ConsentButtons } from './consent-buttons'
import { allowedCallback } from './redirect-check'

export const dynamic = 'force-dynamic'

type Params = Promise<Record<string, string | string[] | undefined>>

export default async function MCPConsent({ searchParams }: { searchParams: Params }) {
  const target = resolveTarget(process.env)
  const query = await searchParams
  const user = await getUser()
  const owner = process.env.BOOZER_MCP_OWNER_ID
  const client = process.env.BOOZER_MCP_CLIENT_ID
  const callback = process.env.BOOZER_MCP_REDIRECT_URI
  const scope = query.scope
  const scopes = typeof scope === 'string' ? scope.split(' ').filter(Boolean) : []
  if (!target || !owner || !client || !callback || !allowedCallback(callback, target, process.env.VERCEL_ENV) || !user || user.id !== owner ||
      query.client_id !== client || query.redirect_uri !== callback || query.resource !== target.resource ||
      query.response_type !== 'code' || query.code_challenge_method !== 'S256' ||
      !scopes.includes('openid') || scopes.some(value => !['openid', 'profile', 'email', 'offline_access'].includes(value))) {
    return <main className="p-6">Authorization denied. Verify the client configuration and resource.</main>
  }
  const callbackUrl = new URL(callback)

  return <main className="min-h-dvh bg-gray-50 px-4 py-10 sm:flex sm:items-center sm:justify-center dark:bg-slate-950 dark:text-slate-100">
    <section className="mx-auto w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-6 flex items-center gap-3">
        <Image src="/icons/icon-192.png" alt="Boozer" width={52} height={52} className="rounded-2xl" />
        <div><p className="text-xl font-bold">Boozer</p><p className="text-xs font-semibold uppercase text-indigo-600">{target.environment === 'dev' ? 'Development environment' : 'Production environment'}</p></div>
      </div>
      <h1 className="text-2xl font-bold">Connect the registered client</h1>
      <p className="mt-2 text-sm">Signed in as {user.email}. This connection can read your Boozer data and prepare and commit drafts.</p>
      <p className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50 p-3 text-sm text-indigo-900">
        {target.environment === 'dev' ? 'DEV only. This connection cannot access Production.' : 'Production access can change your real Boozer data.'} Review each draft before confirming changes.
      </p>
      <dl className="mt-5 space-y-2 break-all text-xs">
        <dt className="font-semibold">Client ID</dt><dd>{client}</dd>
        <dt className="font-semibold">Callback host</dt><dd>{callbackUrl.host}</dd>
        <dt className="font-semibold">Resource</dt><dd>{target.resource}</dd>
        <dt className="font-semibold">OAuth scopes</dt><dd>{scope}</dd>
      </dl>
      {['localhost', '127.0.0.1', '[::1]'].includes(callbackUrl.hostname) &&
        <p className="mt-4 text-sm">This callback is on your computer. The client name alone does not establish who operates it.</p>}
      <ConsentButtons />
    </section>
  </main>
}
