export function callbackMatches(actual: string, expected: string): boolean {
  try {
    const a = new URL(actual)
    const e = new URL(expected)
    if (e.origin !== 'https://chatgpt.com' || !/^\/connector(_platform_oauth_redirect|\/oauth\/[A-Za-z0-9_-]+)$/.test(e.pathname)) return false
    return !a.username && !a.password && !a.hash && !e.username && !e.password && !e.hash && !e.search && a.origin === e.origin && a.pathname === e.pathname
  } catch { return false }
}
