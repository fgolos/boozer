/** Redaction for locally saved diagnostics. Retailer content is untrusted and may echo request metadata. */

const SENSITIVE_PARAM = /(token|key|auth|sig|session|sid|secret|pass|email|nonce|csrf)/i
const SENSITIVE_ENV = /(USER|PASS|TOKEN|SECRET|KEY|AUTH|CREDENTIAL)/i

export function sanitizeUrl(value: string): string {
  try {
    const url = new URL(value)
    url.username = ''
    url.password = ''
    for (const key of [...url.searchParams.keys()]) if (SENSITIVE_PARAM.test(key)) url.searchParams.set(key, 'redacted')
    return url.toString()
  } catch {
    return sanitizeText(value)
  }
}

function secretValues(): string[] {
  return Object.entries(process.env)
    .filter(([name, value]) => SENSITIVE_ENV.test(name) && typeof value === 'string' && value.length >= 6)
    .map(([, value]) => value as string)
    .sort((a, b) => b.length - a.length)
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function sanitizeText(text: string): string {
  let out = text
  for (const secret of secretValues()) {
    out = out.replace(new RegExp(escapeRegExp(secret), 'g'), '[redacted]')
    const encoded = encodeURIComponent(secret)
    if (encoded !== secret) out = out.replace(new RegExp(escapeRegExp(encoded), 'g'), '[redacted]')
  }
  return out
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]')
    .replace(/\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b/gi, '[ip]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/((?:form_key|csrf[\w-]*|nonce|token|session[\w-]*|sid|authorization|cookie)["']?\s*[:=]\s*["']?)[^"'&\s,;}<]+/gi, '$1[redacted]')
    .replace(/\b(?=[A-Za-z0-9+/_=]*\d)(?=[A-Za-z0-9+/_=]*[A-Za-z])[A-Za-z0-9+/_=]{32,}\b/g, '[redacted]')
}

/**
 * Produces a bounded, sanitised excerpt of a response body. Scripts (except JSON-LD), styles, SVG and comments
 * are dropped; the excerpt is centred on the first focus term found so the relevant listing is visible.
 */
export function responseExcerpt(body: string, focusTerms: string[], maxChars = 4_000): string {
  const stripped = body
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b(?![^>]*application\/ld\+json)[^>]*>[\s\S]*?<\/script>/gi, '<script>…</script>')
    .replace(/<(style|svg|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
  const lower = stripped.toLowerCase()
  const bodyStart = lower.indexOf('<body')
  const hits = focusTerms.map((term) => lower.indexOf(term.toLowerCase())).filter((i) => i >= 0)
  const focus = hits.length ? Math.min(...hits) : -1
  const start = focus >= 0 ? Math.max(0, focus - Math.floor(maxChars / 4)) : Math.max(0, bodyStart)
  const slice = stripped.slice(start, start + maxChars)
  const prefix = start > 0 ? '…' : ''
  const suffix = start + maxChars < stripped.length ? '…' : ''
  return sanitizeText(`${prefix}${slice}${suffix}`)
}
