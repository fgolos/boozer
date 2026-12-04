// Only known same-origin app destinations may survive authentication.
const localOrigin = 'https://boozer.invalid'
export function safeNext(value: string | null | undefined, fallback = '/'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') ||
      value.includes('\\') || Array.from(value).some(char => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) return fallback
  try {
    const url = new URL(value, localOrigin)
    if (url.origin !== localOrigin || /%(?:2f|5c|00|0a|0d)/i.test(url.pathname)) return fallback
    if (url.pathname !== '/' && url.pathname !== '/auth/mcp-consent' &&
        !/^\/(purchases|items|stores)(?:\/|$)/.test(url.pathname)) return fallback
    return url.pathname + url.search
  } catch {
    return fallback
  }
}
export function loginPath(next: string) {
  const target = safeNext(next)
  return target === '/' ? '/login' : '/login?next=' + encodeURIComponent(target)
}
export function authCallbackUrl(origin: string, next: string | null) {
  const url = new URL('/auth/callback', origin)
  const target = safeNext(next)
  if (target !== '/') url.searchParams.set('next', target)
  return url.toString()
}
