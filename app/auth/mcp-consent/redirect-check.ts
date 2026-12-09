import type { Target } from '@/lib/mcp/security'

export function callbackMatches(actual: string, expected: string): boolean {
  try {
    const a = new URL(actual)
    const e = new URL(expected)
    if (e.origin !== 'https://chatgpt.com' || !/^\/connector(_platform_oauth_redirect|\/oauth\/[A-Za-z0-9_-]+)$/.test(e.pathname)) return false
    return !a.username && !a.password && !a.hash && !e.username && !e.password && !e.hash && !e.search && a.origin === e.origin && a.pathname === e.pathname
  } catch { return false }
}

export function allowedCallback(callback: string, target: Target, vercelEnv?: string): boolean {
  if (callbackMatches(callback, callback)) return true
  if (target.environment !== 'dev' || vercelEnv || target.url !== 'http://localhost:3434') return false
  try {
    const url = new URL(callback)
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      !!url.port && !url.username && !url.password && !url.search && !url.hash
  } catch {
    return false
  }
}
