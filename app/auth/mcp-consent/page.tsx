import Image from 'next/image'
import { getUser } from '@/lib/neon/server'
import { resolveTarget } from '@/lib/mcp/security'
import { ConsentButtons } from './consent-buttons'
import { allowedCallback } from './redirect-check'
import { Badge } from '@/components/ui/Badge'
import { ButtonLink } from '@/components/ui/Button'
import { EmptyState, Notice } from '@/components/ui/States'
import { Card, PageContainer } from '@/components/ui/Surfaces'
import { ROUTES } from '@/lib/routes'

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
    return (
      <PageContainer>
        <EmptyState heading="h1" title="Authorization denied"
          description="Verify the client configuration and resource."
          action={<ButtonLink variant="secondary" href={ROUTES.home}>Back to Home</ButtonLink>} />
      </PageContainer>
    )
  }
  const callbackUrl = new URL(callback)

  return <PageContainer className="flex min-h-dvh items-center justify-center">
    <Card className="w-full space-y-4">
      <div className="flex items-center gap-3">
        <Image src="/icons/icon-192.png" alt="" width={52} height={52} className="rounded-xl" />
        <div><p className="text-lg font-bold">Boozer</p><Badge tone={target.environment === 'dev' ? 'warning' : 'neutral'}>{target.environment === 'dev' ? 'Development environment' : 'Production environment'}</Badge></div>
      </div>
      <div className="space-y-1">
        <h1 className="text-lg font-bold">Connect the registered client</h1>
        <p className="wrap-anywhere text-sm text-ink-muted">Signed in as {user.email}. This connection can read your Boozer data and prepare and commit drafts.</p>
      </div>
      <Notice tone="warning">
        {target.environment === 'dev' ? 'DEV only. This connection cannot access Production.' : 'Production access can change your real Boozer data.'}{' '}Review each draft before confirming changes.
      </Notice>
      <dl className="space-y-2 wrap-anywhere text-sm text-ink-muted">
        <div><dt className="font-semibold">Client ID</dt><dd>{client}</dd></div>
        <div><dt className="font-semibold">Callback host</dt><dd>{callbackUrl.host}</dd></div>
        <div><dt className="font-semibold">Resource</dt><dd>{target.resource}</dd></div>
        <div><dt className="font-semibold">OAuth scopes</dt><dd>{scope}</dd></div>
      </dl>
      {['localhost', '127.0.0.1', '[::1]'].includes(callbackUrl.hostname) &&
        <Notice>This callback is on your computer. The client name alone does not establish who operates it.</Notice>}
      <ConsentButtons />
    </Card>
  </PageContainer>
}
