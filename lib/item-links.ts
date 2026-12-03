export type ItemLinks = { manufacturer_url: string | null; diffords_url: string | null }

export function normalizeItemLink(value: string | null | undefined, diffords = false): string | null {
  const input = value?.trim()
  if (!input) return null
  let url: URL
  try { url = new URL(input) } catch { throw new Error('Enter a valid product URL.') }
  if (input.length > 2000 || !/^https?:\/\/[a-z0-9][a-z0-9.-]*(?::[0-9]+)?\/[^\s]+$/i.test(input) || url.username || url.password || !url.hostname || url.pathname === '/') {
    throw new Error('Enter a direct HTTP(S) product URL.')
  }
  if (diffords && (url.protocol !== 'https:' || !['diffordsguide.com','www.diffordsguide.com'].includes(url.hostname) || !/^\/beer-wine-spirits\/\d+\/[^/]+\/?$/.test(url.pathname))) {
    throw new Error("Enter a Difford's Guide product card URL.")
  }
  return input
}
