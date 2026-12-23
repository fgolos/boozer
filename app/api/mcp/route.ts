import { errors } from 'jose'
import { createGateway } from '@/lib/mcp/gateway'
import { makeHandler } from '@/lib/mcp/handler'
import { allowedOrigin, resolveTarget, verifyToken, type Target } from '@/lib/mcp/security'

export const runtime = 'nodejs'
// search_offers runs up to three Scout searches in parallel; SmartAkcija alone may take 20 s.
export const maxDuration = 60
const secureHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
const challenge = (target: Target) => new Response('Unauthorized', {
  status: 401,
  headers: { ...secureHeaders, 'WWW-Authenticate': `Bearer resource_metadata="${target.metadata}", scope="openid"` },
})

async function handle(request: Request) {
  const target = resolveTarget(process.env)
  if (!target || !process.env.NEON_MCP_DATABASE_URL) return new Response('Boozer MCP is disabled', { status: 503, headers: secureHeaders })
  if (new URL(request.url).origin !== target.url || !allowedOrigin(request.headers.get('origin'), target)) {
    return new Response('Forbidden', { status: 403, headers: secureHeaders })
  }
  const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9._-]+)$/i)?.[1]
  if (!token || token.length > 16384) return challenge(target)
  let identity
  try {
    identity = await verifyToken(token, target)
  } catch (error) {
    if (error instanceof errors.JOSEError) return challenge(target)
    console.error('MCP token verification unavailable', error)
    return new Response('MCP authorization unavailable', { status: 503, headers: secureHeaders })
  }
  if (!identity) return challenge(target)

  const gateway = createGateway(target, identity)
  const access = await gateway.rpc('boozer_mcp_call', { p_tool: 'check_access', p_args: {} })
  if (access.error?.code === '42501') return challenge(target)
  if (access.error || !access.data || typeof access.data !== 'object' ||
      !('authorized' in access.data) || access.data.authorized !== true ||
      !('environment' in access.data) || access.data.environment !== target.environment) {
    return new Response('MCP authorization unavailable', { status: 503, headers: secureHeaders })
  }

  if (request.method === 'POST') {
    const declared = request.headers.get('content-length')
    if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > 400000)) {
      return new Response('Request too large', { status: 413, headers: secureHeaders })
    }
    if (!request.body) return new Response('Missing body', { status: 400, headers: secureHeaders })
    const reader = request.body.getReader()
    const chunks: Uint8Array[] = []
    let length = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        length += value.byteLength
        if (length > 400000) {
          await reader.cancel()
          return new Response('Request too large', { status: 413, headers: secureHeaders })
        }
        chunks.push(value)
      }
    } finally { reader.releaseLock() }
    const body = new Uint8Array(length)
    let offset = 0
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength }
    request = new Request(request.url, { method: 'POST', headers: request.headers, body, signal: request.signal })
  }
  const response = await makeHandler(gateway, target).fetch(request)
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(secureHeaders)) headers.set(key, value)
  return new Response(response.body, { status: response.status, headers })
}

export const GET = handle
export const POST = handle
export const DELETE = handle
