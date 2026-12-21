import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, type JWTPayload } from 'jose'
import { PURCHASE_APP_ORIGINS } from './purchase-links'

export const DEV_ISSUER = 'https://ep-plain-credit-bgvmb85k.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth'
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const HASH = /^[a-f0-9]{64}$/

export type Environment = 'dev' | 'prod'
export type Target = { environment: Environment; url: string; issuer: string; resource: string; metadata: string }
export type Identity = { owner: string; client: string; session: string }

export function resolveTarget(env: Record<string, string | undefined>): Target | null {
  const environment = env.BOOZER_MCP_ENV
  const issuer = env.NEON_AUTH_BASE_URL
  const resource = env.BOOZER_MCP_RESOURCE_URL
  if ((environment !== 'dev' && environment !== 'prod') || !issuer || !resource) return null
  if (environment === 'dev' && (issuer !== DEV_ISSUER || env.VERCEL_ENV === 'production')) return null
  if (environment === 'prod' && (issuer === DEV_ISSUER || env.VERCEL_ENV !== 'production' || env.BOOZER_MCP_PROD_ENABLED !== 'true')) return null
  if ((env.VERCEL_ENV === 'preview' || (!env.VERCEL_ENV && env.NODE_ENV === 'production')) &&
      env.BOOZER_MCP_PROD_ENABLED === 'true') return null
  if (env.VERCEL_ENV === 'preview' && resource !== `${PURCHASE_APP_ORIGINS.dev}/api/mcp`) return null
  try {
    const auth = new URL(issuer)
    const endpoint = new URL(resource)
    if (auth.protocol !== 'https:' || auth.username || auth.password || auth.search || auth.hash ||
        endpoint.username || endpoint.password || endpoint.search || endpoint.hash || endpoint.pathname !== '/api/mcp' ||
        (endpoint.protocol !== 'https:' && !(environment === 'dev' && endpoint.protocol === 'http:' && endpoint.hostname === 'localhost'))) return null
    if (!env.VERCEL_ENV && env.NODE_ENV === 'production' &&
        endpoint.origin !== PURCHASE_APP_ORIGINS.dev &&
        !(endpoint.protocol === 'http:' && endpoint.hostname === 'localhost')) return null
    const metadata = new URL('/.well-known/oauth-protected-resource' + endpoint.pathname, endpoint.origin).href
    return { environment, issuer, resource, url: endpoint.origin, metadata }
  } catch {
    return null
  }
}

export function identityFromClaims(payload: JWTPayload): Identity | null {
  const { sub, client_id: client, sid, scope, iat, exp } = payload
  if (typeof sub !== 'string' || !UUID.test(sub) || typeof client !== 'string' || !client ||
      typeof sid !== 'string' || !UUID.test(sid) || typeof scope !== 'string' ||
      !scope.split(' ').includes('openid') || typeof iat !== 'number' || typeof exp !== 'number' ||
      iat > Math.floor(Date.now() / 1000) + 60 || exp <= iat || exp - iat > 3660) return null
  return { owner: sub, client, session: sid }
}

const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

export async function verifyToken(token: string, target: Target, key?: JWTVerifyGetKey): Promise<Identity | null> {
  if (!key) {
    key = jwks.get(target.issuer)
    if (!key) {
      const remote = createRemoteJWKSet(new URL(target.issuer + '/.well-known/jwks.json'))
      jwks.set(target.issuer, remote)
      key = remote
    }
  }
  const { payload } = await jwtVerify(token, key, {
    issuer: target.issuer,
    audience: target.resource,
    algorithms: ['EdDSA'],
    requiredClaims: ['iss', 'aud', 'sub', 'exp', 'iat'],
  })
  return identityFromClaims(payload)
}

export function allowedOrigin(origin: string | null, target: Target): boolean {
  return origin === null || origin === 'https://chatgpt.com' || origin === target.url
}
