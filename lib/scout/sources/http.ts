import { AsyncLocalStorage } from 'node:async_hooks'
import https from 'node:https'
import { SocksProxyAgent } from 'socks-proxy-agent'
import type { Offer, SourceFailureKind } from '../types'

export type ExtractionStats = {
  /** Product listings/items found in the response before validation. */
  listings: number
  /** Listings converted into offers (after intentional source filters). */
  parsed: number
  /** Listings skipped because a title or price could not be read. */
  unreadable: number
  /** Listings whose stock status field was absent. */
  missingAvailability: number
}

export type SearchPayload = {
  offers: Offer[]
  warning?: string
  /** Matching products may be missing (unreadable listings, unloaded or capped result pages), unlike informational warnings. */
  incomplete?: boolean
  extraction?: ExtractionStats
}

export type SourceErrorKind = 'access' | 'http' | 'format' | 'structure'

/** A classified source failure, so callers can tell blocking and layout changes from genuine empty results. */
export class SourceError extends Error {
  constructor(
    readonly kind: SourceErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'SourceError'
  }
}

/** Classifies a source failure for result status and health diagnostics. */
export function classifyError(err: unknown): { kind: SourceFailureKind; message: string; status?: number } {
  const e = err as { name?: string; message?: string; kind?: string; status?: number; code?: string; cause?: { code?: string; message?: string } }
  const message = typeof e?.message === 'string' && e.message ? e.message : String(err)
  if (e?.name === 'SourceError' && typeof e.kind === 'string') return { kind: e.kind as SourceFailureKind, message, status: e.status }
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError' || message === 'Timed out') return { kind: 'timeout', message: 'Timed out' }
  const status = /^HTTP (\d{3})$/.exec(message)
  if (status) return { kind: [401, 403, 407, 429, 451].includes(Number(status[1])) ? 'access' : 'http', message, status: Number(status[1]) }
  const code = e?.code ?? e?.cause?.code
  if (code || /fetch failed|socket|ECONN|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|proxy|socks|certificate|TLS/i.test(message)) {
    const detail = e?.cause?.message && !message.includes(e.cause.message) ? `${message} (${e.cause.message})` : message
    return { kind: 'transport', message: detail }
  }
  if (e?.name === 'TypeError' || e?.name === 'RangeError' || e?.name === 'SyntaxError') return { kind: 'parser', message: `${e.name}: ${message}` }
  return { kind: 'unknown', message }
}

export type RequestRecord = {
  url: string
  via: 'direct' | 'proxy'
  status: number | null
  contentType: string | null
  bytes: number | null
  durationMs: number
  error?: string
  /** Raw response body (bounded); only captured inside `withRequestLog` for health diagnostics. */
  body?: string
}

const requestLog = new AsyncLocalStorage<RequestRecord[]>()
const MAX_LOGGED_BODY = 200_000

/** Records every source request made by `fn` (including bounded bodies) for local diagnostics. */
export function withRequestLog<T>(records: RequestRecord[], fn: () => Promise<T>): Promise<T> {
  return requestLog.run(records, fn)
}

function logRequest(record: RequestRecord) {
  const records = requestLog.getStore()
  if (!records) return
  records.push(record.body && record.body.length > MAX_LOGGED_BODY ? { ...record, body: record.body.slice(0, MAX_LOGGED_BODY) } : record)
}

const CHALLENGE_PATTERNS: [RegExp, string][] = [
  [/<title>\s*Human verification\s*<\/title>|anubis_challenge/i, 'Anubis human-verification page'],
  [/<title>\s*Just a moment\.\.\.\s*<\/title>|id="challenge-form"|cf-browser-verification/i, 'Cloudflare challenge page'],
  [/<title>\s*Attention Required! \| Cloudflare\s*<\/title>/i, 'Cloudflare block page'],
  [/<title>\s*(Access denied|Request blocked)[^<]*<\/title>/i, 'access-denied page'],
]

/** Recognises bot-protection pages that are served with HTTP 200 instead of an error status. */
export function detectBlockedPage(body: string): string | null {
  const head = body.slice(0, 20_000)
  return CHALLENGE_PATTERNS.find(([pattern]) => pattern.test(head))?.[1] ?? null
}

function checkResponse(status: number, body: string): void {
  if (status >= 400) {
    const access = [401, 403, 407, 429, 451].includes(status)
    throw new SourceError(access ? 'access' : 'http', `HTTP ${status}`, status)
  }
  const blocked = detectBlockedPage(body)
  if (blocked) throw new SourceError('access', `Blocked by bot protection (${blocked})`, status)
}

const SKIPPED_REASON = 'could not be read (missing title or price)'

/**
 * Turns a parser's raw extraction into a search payload. A page with neither listings nor a recognised
 * empty-results message is treated as a structural failure instead of a genuine empty result, and
 * partial extraction keeps the usable offers while surfacing a warning. Unreadable listings, or a caller
 * reporting `incomplete` retrieval, mark the payload incomplete; stock-status and proxy warnings do not.
 */
export function extractionPayload(
  extraction: { offers: Offer[]; listings: number; unreadable: number; missingAvailability?: number; emptyMarker?: boolean },
  warning?: string,
  incomplete = false,
): SearchPayload {
  const { offers, listings, unreadable, missingAvailability = 0, emptyMarker } = extraction
  if (listings === 0 && emptyMarker === false) {
    throw new SourceError('structure', 'Search page not recognised: no product listings or empty-results message found')
  }
  const warnings = [
    unreadable > 0 && `${unreadable} of ${listings} listings ${SKIPPED_REASON}`,
    missingAvailability > 0 && `${missingAvailability} listings had no stock status`,
    warning,
  ].filter((w): w is string => Boolean(w))
  return {
    offers,
    ...(warnings.length ? { warning: warnings.join('; ') } : {}),
    ...(incomplete || unreadable > 0 ? { incomplete: true } : {}),
    extraction: { listings, parsed: offers.length, unreadable, missingAvailability },
  }
}

export function extractionOf(result: Offer[] | SearchPayload): ExtractionStats | undefined {
  return Array.isArray(result) ? undefined : result.extraction
}

export type SourceAdapter = {
  id: string
  name: string
  timeoutMs?: number
  /** Bump when cached offer semantics change, without invalidating unrelated sources. */
  cacheVersion?: number
  /** Revalidate offers whose observation can expire before the source cache entry does. */
  isOfferFresh?: (offer: Offer, now: Date) => boolean
  search: (query: string, signal: AbortSignal) => Promise<Offer[] | SearchPayload>
}

export function toOffers(result: Offer[] | SearchPayload): Offer[] {
  return Array.isArray(result) ? result : result.offers
}

export function warningOf(result: Offer[] | SearchPayload): string | undefined {
  return Array.isArray(result) ? undefined : result.warning
}

export function incompleteOf(result: Offer[] | SearchPayload): boolean {
  return !Array.isArray(result) && result.incomplete === true
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

// A few stores sit behind Cloudflare rules that block cloud/datacenter IPs (e.g. Vercel's) but allow
// residential ones. Routing just those requests through a residential SOCKS5 proxy (e.g. NordVPN's,
// see SCOUT_SOCKS_* below) works around it. If the proxy itself can't connect (e.g. a network that
// blocks the SOCKS5 protocol), fetchText retries directly. Unset -> always a direct fetch, as before.
let proxyAgent: SocksProxyAgent | null | undefined
function getProxyAgent(): SocksProxyAgent | null {
  if (proxyAgent !== undefined) return proxyAgent
  const user = process.env.SCOUT_SOCKS_USER
  const pass = process.env.SCOUT_SOCKS_PASS
  const host = process.env.SCOUT_SOCKS_HOST ?? 'se.socks.nordhold.net:1080'
  proxyAgent = user && pass ? new SocksProxyAgent(`socks5h://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}`) : null
  return proxyAgent
}

/** Node's `https` + a SOCKS5 agent; `fetch` (undici) doesn't support SOCKS dispatchers directly. */
function fetchViaProxyAgent(
  url: string,
  signal: AbortSignal,
  agent: SocksProxyAgent,
  accept: string,
  userAgent: string,
): Promise<string> {
  const started = Date.now()
  return new Promise<string>((resolve, reject) => {
    const req = https.request(
      url,
      { agent, headers: { 'user-agent': userAgent, accept, 'accept-language': 'lt,en;q=0.8', 'accept-encoding': 'identity' } },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          fetchViaProxyAgent(new URL(res.headers.location, url).toString(), signal, agent, accept, userAgent).then(resolve, reject)
          return
        }
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          const body = Buffer.concat(chunks).toString('utf8')
          const status = res.statusCode ?? 0
          logRequest({
            url,
            via: 'proxy',
            status,
            contentType: res.headers['content-type'] ?? null,
            bytes: body.length,
            durationMs: Date.now() - started,
            body,
          })
          try {
            checkResponse(status || 500, body)
            resolve(body)
          } catch (err) {
            reject(err)
          }
        })
        res.on('error', reject)
      },
    )
    req.on('error', (err) => {
      logRequest({ url, via: 'proxy', status: null, contentType: null, bytes: null, durationMs: Date.now() - started, error: err.message })
      reject(err)
    })
    signal.addEventListener('abort', () => req.destroy(new Error('Timed out')), { once: true })
    req.end()
  })
}

/** Raised instead of following a redirect that leaves `FetchOpts.redirectHosts`; the destination is never requested. */
export class ExternalRedirectError extends Error {
  /** Host of the refused destination, or its full origin when the redirect would also leave HTTPS. */
  readonly destination: string
  constructor(readonly location: string) {
    const url = new URL(location)
    const destination = url.protocol === 'https:' ? url.host : url.origin
    super(`Redirected off-site to ${destination}`)
    this.name = 'ExternalRedirectError'
    this.destination = destination
  }
}

export const MAX_REDIRECTS = 5

async function directFetch(
  url: string,
  signal: AbortSignal,
  accept: string,
  userAgent: string,
  redirectHosts?: readonly string[],
): Promise<string> {
  let current = url
  for (let hop = 0; ; hop++) {
    const started = Date.now()
    let res: Response
    let body: string
    try {
      res = await fetch(current, {
        signal,
        headers: { 'user-agent': userAgent, accept, 'accept-language': 'lt,en;q=0.8' },
        redirect: redirectHosts ? 'manual' : 'follow',
        cache: 'no-store',
      })
      body = await res.text()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      logRequest({ url: current, via: 'direct', status: null, contentType: null, bytes: null, durationMs: Date.now() - started, error: message })
      throw err
    }
    logRequest({
      url: current,
      via: 'direct',
      status: res.status,
      contentType: res.headers.get('content-type'),
      bytes: body.length,
      durationMs: Date.now() - started,
      body,
    })
    if (redirectHosts && res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location')
      if (!location) throw new SourceError('http', `HTTP ${res.status} redirect without a Location header`, res.status)
      const next = new URL(location, current)
      // Only HTTPS redirects within the allowed hosts are followed; anything else is reported, not fetched.
      if (next.protocol !== 'https:' || !redirectHosts.includes(next.hostname)) throw new ExternalRedirectError(next.toString())
      if (hop >= MAX_REDIRECTS) throw new SourceError('http', `Too many redirects (more than ${MAX_REDIRECTS})`, res.status)
      current = next.toString()
      continue
    }
    checkResponse(res.status, body)
    return body
  }
}

export type FetchOpts = {
  viaProxy?: boolean
  onFallback?: (proxyErr: Error) => void
  userAgent?: string
  /** Follow redirects manually, only within these hosts over HTTPS (see `ExternalRedirectError`). Direct fetches only: the proxy path still follows every redirect. */
  redirectHosts?: readonly string[]
}

export async function fetchText(
  url: string,
  signal: AbortSignal,
  accept = 'text/html,application/json',
  opts: FetchOpts = {},
): Promise<string> {
  const userAgent = opts.userAgent ?? UA
  const agent = opts.viaProxy ? getProxyAgent() : null
  if (!agent) return directFetch(url, signal, accept, userAgent, opts.redirectHosts)
  try {
    return await fetchViaProxyAgent(url, signal, agent, accept, userAgent)
  } catch (proxyErr) {
    // Some networks (e.g. corporate firewalls) block the proxy protocol itself while still
    // allowing plain HTTPS browsing, so a direct fetch may succeed even when the proxy can't connect.
    try {
      const text = await directFetch(url, signal, accept, userAgent, opts.redirectHosts)
      const err = proxyErr instanceof Error ? proxyErr : new Error(String(proxyErr))
      // A broken proxy (e.g. expired NordVPN credentials) is otherwise invisible once the
      // fallback saves the request, so log it and let the caller surface a UI warning too.
      console.warn(`[proxy] ${url} failed via proxy (${err.message}); used a direct fetch instead`)
      opts.onFallback?.(err)
      return text
    } catch {
      throw proxyErr
    }
  }
}

export async function fetchJson<T>(url: string, signal: AbortSignal, opts?: FetchOpts): Promise<T> {
  const text = await fetchText(url, signal, 'application/json', opts)
  try {
    return JSON.parse(text) as T
  } catch (err) {
    throw new SourceError('format', `Malformed JSON response (${err instanceof Error ? err.message : String(err)})`)
  }
}

/** Rejects a JSON payload whose top-level shape no longer matches what the parser expects. */
export function expectShape(valid: boolean, description: string): void {
  if (!valid) throw new SourceError('format', `Unexpected response format: expected ${description}`)
}

const TRACKING_PARAMS = /^(search|q|utm_.*|_.*)$/

export function absoluteUrl(href: string | undefined | null, base: string): string | null {
  if (!href) return null
  try {
    const u = new URL(href, base)
    for (const key of [...u.searchParams.keys()]) if (TRACKING_PARAMS.test(key)) u.searchParams.delete(key)
    return u.toString()
  } catch {
    return null
  }
}
