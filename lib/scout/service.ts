import { cacheTtlMs, defaultCacheDir, FileCache, type Cache } from './cache'
import { storeSearchTerm } from './match'
import { rankForQuery, type RankedResults, type RankOptions } from './scoring'
import { SOURCES, type SourceAdapter } from './sources'
import { classifyError, incompleteOf, toOffers, warningOf } from './sources/http'
import type { Offer, SearchStreamEvent, SourceResult } from './types'

export type SearchOptions = {
  cache: Cache
  ttlMs: number
  refresh?: boolean
  timeoutMs?: number
}

export const normalizeQueryKey = (q: string) => q.trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * Older entries stored a bare offer array; newer ones keep the source warning alongside the offers. Entries
 * with a warning record `incomplete`; one written before that flag existed is treated as incomplete.
 */
type CachedResult = Offer[] | { offers: Offer[]; warning?: string; incomplete?: boolean }

export async function searchSource(
  source: SourceAdapter,
  query: string,
  { cache, ttlMs, refresh = false, timeoutMs = 10_000 }: SearchOptions,
): Promise<SourceResult> {
  const started = Date.now()
  const key = `v${source.cacheVersion ?? 1}:${source.id}:${normalizeQueryKey(query)}`
  const base = { sourceId: source.id, sourceName: source.name }

  if (!refresh) {
    const hit = await cache.get<CachedResult>(key, ttlMs)
    if (hit) {
      const { isOfferFresh } = source
      const cachedOffers = Array.isArray(hit.value) ? hit.value : hit.value.offers
      const warning = Array.isArray(hit.value) ? undefined : hit.value.warning
      const incomplete = !Array.isArray(hit.value) && (hit.value.incomplete ?? Boolean(warning))
      const offers = isOfferFresh ? cachedOffers.filter((offer) => isOfferFresh(offer, new Date())) : cachedOffers
      return {
        ...base,
        status: 'ok',
        offers,
        ...(warning ? { warning } : {}),
        ...(incomplete ? { incomplete } : {}),
        cached: true,
        fetchedAt: hit.storedAt,
        durationMs: Date.now() - started,
      }
    }
  }

  try {
    const result = await source.search(query, AbortSignal.timeout(source.timeoutMs ?? timeoutMs))
    const offers = toOffers(result)
    const warning = warningOf(result)
    const incomplete = incompleteOf(result)
    // An empty result that came with a warning (unreadable listings, proxy trouble, …) is suspicious:
    // serve it, but don't let it masquerade as a trustworthy cached "no results" for the next 12 h.
    if (offers.length > 0 || !warning) {
      await cache.set<CachedResult>(key, warning ? { offers, warning, incomplete } : { offers }).catch(() => undefined)
    }
    return {
      ...base,
      status: 'ok',
      offers,
      warning,
      ...(incomplete ? { incomplete } : {}),
      cached: false,
      fetchedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
    }
  } catch (err) {
    const error =
      err instanceof Error ? (err.name === 'TimeoutError' ? 'Timed out' : err.message) : 'Unknown error'
    return {
      ...base,
      status: 'error',
      offers: [],
      error,
      errorKind: classifyError(err).kind,
      cached: false,
      fetchedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
    }
  }
}

/** Runs all sources in parallel and yields each result as soon as it completes. */
export async function* searchAll(
  sources: SourceAdapter[],
  query: string,
  opts: SearchOptions,
): AsyncGenerator<SourceResult> {
  const pending = new Map<number, Promise<{ i: number; result: SourceResult }>>()
  sources.forEach((s, i) => pending.set(i, searchSource(s, query, opts).then((result) => ({ i, result }))))
  while (pending.size > 0) {
    const { i, result } = await Promise.race(pending.values())
    pending.delete(i)
    yield result
  }
}

export const QUERY_MIN_LENGTH = 2
export const QUERY_MAX_LENGTH = 100

/** An invalid search request; callers map it to HTTP 400 before any retailer is contacted. */
export class ScoutRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ScoutRequestError'
  }
}

export type ScoutSearchRequest = {
  query: string
  /** Limits the search to these source IDs; omitted means every source. */
  sourceIds?: string[]
  /** Skips cached results; fresh results are still cached. */
  refresh?: boolean
}

/** Overridable for tests; defaults are the live source registry and the instance-local file cache. */
export type ScoutSearchDeps = { sources?: SourceAdapter[]; cache?: Cache; ttlMs?: number }

export type ScoutSearchResult = { query: string; sources: SourceResult[]; ranked: RankedResults }

let fileCache: Cache | undefined

function selectSources(all: SourceAdapter[], ids?: string[]): SourceAdapter[] {
  if (!ids) return all
  const unknown = ids.find((id) => !all.some((source) => source.id === id))
  if (unknown !== undefined) throw new ScoutRequestError(`Unknown source: ${unknown.slice(0, 40)}`)
  return all.filter((source) => ids.includes(source.id))
}

/** Validates `q`, `refresh=1` and optional `sources` (comma-separated or repeated source IDs). */
export function parseScoutSearchParams(params: URLSearchParams): ScoutSearchRequest {
  const query = (params.get('q') ?? '').trim().slice(0, QUERY_MAX_LENGTH)
  if (query.length < QUERY_MIN_LENGTH) throw new ScoutRequestError(`Query must be at least ${QUERY_MIN_LENGTH} characters`)
  const ids = [...new Set(params.getAll('sources').flatMap((value) => value.split(',')).map((id) => id.trim()).filter(Boolean))]
  const sourceIds = ids.length > 0 ? ids : undefined
  selectSources(SOURCES, sourceIds)
  return { query, refresh: params.get('refresh') === '1', ...(sourceIds ? { sourceIds } : {}) }
}

function startSearch({ query, sourceIds, refresh = false }: ScoutSearchRequest, deps: ScoutSearchDeps) {
  const sources = selectSources(deps.sources ?? SOURCES, sourceIds)
  const cache = deps.cache ?? (fileCache ??= new FileCache(defaultCacheDir()))
  const results = searchAll(sources, storeSearchTerm(query), { cache, ttlMs: deps.ttlMs ?? cacheTtlMs(), refresh })
  return { sources, results }
}

/** Progressive search: a `start` event, one `source` event per source as it completes, then `done`. */
export async function* streamScoutSearch(request: ScoutSearchRequest, deps: ScoutSearchDeps = {}): AsyncGenerator<SearchStreamEvent> {
  const { sources, results } = startSearch(request, deps)
  yield { type: 'start', query: request.query, sources: sources.map((source) => ({ id: source.id, name: source.name })) }
  for await (const result of results) yield { type: 'source', ...result }
  yield { type: 'done' }
}

/** Complete search with ranked offers, for callers that need one answer rather than a stream. */
export async function searchScout(
  request: ScoutSearchRequest,
  rankOptions: Partial<RankOptions> = {},
  deps: ScoutSearchDeps = {},
): Promise<ScoutSearchResult> {
  const { sources: adapters, results } = startSearch(request, deps)
  const sources: SourceResult[] = []
  for await (const result of results) sources.push(result)
  // Completion order differs between live and cached reads. Rank in registry order so duplicate selection,
  // shelf estimates and tied offers (and therefore MCP page snapshots) depend only on the data.
  const position = new Map(adapters.map((source, index) => [source.id, index]))
  sources.sort((a, b) => position.get(a.sourceId)! - position.get(b.sourceId)!)
  const offers = sources.flatMap((source) => source.offers)
  return { query: request.query, sources, ranked: rankForQuery(request.query, offers, rankOptions) }
}
