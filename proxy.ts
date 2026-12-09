import { getNeonAuth } from '@/lib/neon/auth-server'
import { loginPath } from '@/lib/auth-next'
import { type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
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