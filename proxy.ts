import { getNeonAuth } from '@/lib/neon/auth-server'
import { DEV_DATA_API_URL, requireConsistentEnvironment, requireDataApiUrl } from '@/lib/neon/data-api'
import { DEV_ISSUER, resolveTarget } from '@/lib/mcp/security'
import { loginPath } from '@/lib/auth-next'
import { type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  const vercelEnv = process.env.VERCEL_ENV
  const nodeEnv = process.env.NODE_ENV
  requireConsistentEnvironment(vercelEnv, nodeEnv)
  if (vercelEnv === 'production' || vercelEnv === 'preview' || (!vercelEnv && nodeEnv === 'production')) {
    if (process.env.NEXT_PUBLIC_VERCEL_ENV !== vercelEnv) {
      throw new Error(`${vercelEnv === 'preview' ? 'Preview' : 'Server'} deployment environment is not configured for the browser`)
    }
    if (vercelEnv !== 'production') {
      requireDataApiUrl(process.env.NEON_DATA_API_URL, vercelEnv, nodeEnv)
      requireDataApiUrl(process.env.NEXT_PUBLIC_NEON_DATA_API_URL, vercelEnv, nodeEnv)
      if (process.env.NEON_AUTH_BASE_URL !== DEV_ISSUER) {
        throw new Error('Non-production deployment must use the DEV Neon Auth issuer')
      }
      if ((process.env.BOOZER_MCP_ENV || process.env.BOOZER_MCP_RESOURCE_URL ||
          process.env.NEON_MCP_DATABASE_URL || process.env.BOOZER_MCP_PROD_ENABLED === 'true') &&
          !resolveTarget(process.env)) {
        throw new Error('Non-production deployment must use DEV MCP configuration')
      }
      const connection = process.env.NEON_MCP_DATABASE_URL
      if (connection) {
        const host = new URL(DEV_DATA_API_URL).hostname.replace('.apirest.', '.')
        if (!URL.canParse(connection)) throw new Error('Non-production deployment must use the DEV MCP database endpoint')
        const database = new URL(connection)
        if (!['postgres:', 'postgresql:'].includes(database.protocol) ||
            (database.hostname !== host && database.hostname !== host.replace('.', '-pooler.'))) {
          throw new Error('Non-production deployment must use the DEV MCP database endpoint')
        }
      }
    }
  }
  return getNeonAuth().middleware({
    loginUrl: loginPath(request.nextUrl.pathname + request.nextUrl.search),
    publicRoutes: ['/login', '/auth/mcp-login', '/api/mcp', '/.well-known/oauth-protected-resource'],
  })(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}