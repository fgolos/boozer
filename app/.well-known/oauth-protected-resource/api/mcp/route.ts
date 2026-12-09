import { resolveTarget } from '@/lib/mcp/security'

export function GET(request: Request) {
  const target = resolveTarget(process.env)
  if (!target || new URL(request.url).origin !== target.url) {
    return new Response('Boozer MCP is disabled', { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
  return Response.json({
    resource: target.resource,
    authorization_servers: [target.issuer],
    scopes_supported: ['openid'],
    bearer_methods_supported: ['header'],
  }, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
}
