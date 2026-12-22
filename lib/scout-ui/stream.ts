import type { Offer, SearchStreamEvent, SourceFailureKind } from '@/lib/scout/types'

export type SourceView = {
  id: string
  name: string
  status: 'pending' | 'ok' | 'error'
  count: number
  cached: boolean
  warning?: string
  error?: string
  errorKind?: SourceFailureKind
  fetchedAt?: string
  durationMs?: number
}

export type ScoutSearchState = {
  query: string
  sources: SourceView[]
  /** Offers by source, so a repeated source event replaces rather than duplicates its offers. */
  offersBySource: Record<string, Offer[]>
  done: boolean
  error: string | null
}

export const searchStarting = (query: string): ScoutSearchState =>
  ({ query, sources: [], offersBySource: {}, done: false, error: null })

// Same limits as the search API (`lib/scout/service.ts`).
export const QUERY_MIN_LENGTH = 2
export const QUERY_MAX_LENGTH = 100

export function applySearchEvent(state: ScoutSearchState, event: SearchStreamEvent): ScoutSearchState {
  if (event.type === 'start') {
    return {
      ...state,
      sources: event.sources.map((source) =>
        state.sources.find((known) => known.id === source.id) ?? { ...source, status: 'pending', count: 0, cached: false }),
    }
  }
  if (event.type === 'done') return { ...state, done: true }

  const view: SourceView = {
    id: event.sourceId,
    name: event.sourceName,
    status: event.status,
    count: event.offers.length,
    cached: event.cached,
    warning: event.warning,
    error: event.error,
    errorKind: event.errorKind,
    fetchedAt: event.fetchedAt,
    durationMs: event.durationMs,
  }
  const known = state.sources.some((source) => source.id === view.id)
  return {
    ...state,
    sources: known ? state.sources.map((source) => (source.id === view.id ? view : source)) : [...state.sources, view],
    offersBySource: { ...state.offersBySource, [view.id]: event.offers },
  }
}

export const allOffers = (state: ScoutSearchState): Offer[] => Object.values(state.offersBySource).flat()

export class ScoutSearchError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
  }
}

function failureMessage(status: number, serverMessage?: string): string {
  if (status === 401) return 'Your session has expired. Sign in again to search.'
  if (status === 403) return 'This account cannot use Scout.'
  if (status === 400 && serverMessage) return serverMessage
  return `Search failed (${status}). Try again.`
}

/** Streams `/api/scout/search` NDJSON events; resolves once the server reports that every source has finished. */
export async function streamScoutSearch(
  query: string,
  { refresh, signal, onEvent }: { refresh: boolean; signal: AbortSignal; onEvent: (event: SearchStreamEvent) => void },
): Promise<void> {
  const params = new URLSearchParams({ q: query })
  if (refresh) params.set('refresh', '1')
  const response = await fetch(`/api/scout/search?${params}`, { signal, cache: 'no-store' })
  if (!response.ok || !response.body) {
    let serverMessage: string | undefined
    try {
      serverMessage = (await response.json())?.error
    } catch {
      // Not JSON; use the status alone.
    }
    throw new ScoutSearchError(failureMessage(response.status, serverMessage), response.status)
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  let finished = false
  const emit = (line: string) => {
    if (!line.trim()) return
    const event = JSON.parse(line) as SearchStreamEvent
    if (event.type === 'done') finished = true
    onEvent(event)
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += value
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    lines.forEach(emit)
  }
  emit(buffer)
  if (!finished) throw new ScoutSearchError('The search was interrupted. Results may be incomplete.')
}
