import { getNeonAuth } from '@/lib/neon/auth-server'
import { requireDataApiUrl } from '@/lib/neon/data-api'
import { loginPath } from '@/lib/auth-next'
import { type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  if (process.env.VERCEL_ENV === 'preview') {
    if (process.env.NEXT_PUBLIC_VERCEL_ENV !== 'preview') {
      throw new Error('Preview deployment environment is not configured for the browser')
    }
    requireDataApiUrl(process.env.NEON_DATA_API_URL, 'preview', process.env.NODE_ENV)
    requireDataApiUrl(process.env.NEXT_PUBLIC_NEON_DATA_API_URL, 'preview', process.env.NODE_ENV)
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