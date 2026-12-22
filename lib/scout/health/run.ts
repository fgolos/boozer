import type { RequestRecord, SourceAdapter } from '../sources/http'
import { withRequestLog } from '../sources/http'
import { validateCatalogue, type CatalogueIssue, type ControlDefinition } from './catalogue'
import { evaluateControl, sourceVerdict, worstStatus, type ControlEvaluation, type HealthStatus } from './evaluate'
import { adapterProbe, PROBES, SOURCE_PROFILES, type Probe, type ProbeResult, type SourceProfile } from './sources'

export type QueryRun = {
  query: string
  durationMs: number
  requests: RequestRecord[]
  result?: ProbeResult
  error?: unknown
}

export type ControlReport = { control: ControlDefinition; evaluation: ControlEvaluation; query: QueryRun }

export type SourceReport = {
  sourceId: string
  sourceName: string
  profile: SourceProfile
  status: HealthStatus
  reasons: string[]
  coverage: { approved: number; required: number }
  productionTimeoutMs: number
  controls: ControlReport[]
}

export type HealthReport = {
  startedAt: string
  finishedAt: string
  sourceFilter?: string
  status: HealthStatus
  catalogueIssues: CatalogueIssue[]
  sources: SourceReport[]
}

export type HealthCheckOptions = {
  catalogue: unknown
  sources: SourceAdapter[]
  /** Restrict the run to one registered source; no other source is queried. */
  sourceFilter?: string
  /** Sources checked in parallel. Controls within a source always run one at a time. */
  concurrency?: number
  /** Pause between queries to the same source. */
  queryGapMs?: number
  /** Overrides the per-query timeout (defaults to twice the production timeout, at least 30 s). */
  timeoutMs?: (source: SourceAdapter) => number
  probes?: Record<string, Probe>
  onProgress?: (message: string) => void
  now?: () => Date
}

const DEFAULT_PRODUCTION_TIMEOUT_MS = 10_000
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const index = next++
      results[index] = await fn(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

export class UnknownSourceError extends Error {
  constructor(sourceId: string, validIds: string[]) {
    super(`Unknown source "${sourceId}". Valid sources: ${validIds.join(', ')}`)
    this.name = 'UnknownSourceError'
  }
}

/** Runs approved controls through the production search adapters with fresh (uncached) requests. */
export async function runHealthCheck(options: HealthCheckOptions): Promise<HealthReport> {
  const now = options.now ?? (() => new Date())
  const startedAt = now().toISOString()
  const allIds = options.sources.map((s) => s.id)
  if (options.sourceFilter && !allIds.includes(options.sourceFilter)) throw new UnknownSourceError(options.sourceFilter, allIds)

  const validation = validateCatalogue(options.catalogue, allIds)
  const selected = options.sourceFilter ? options.sources.filter((s) => s.id === options.sourceFilter) : options.sources
  const catalogueIssues = options.sourceFilter
    ? validation.issues.filter((issue) => !issue.sourceId || issue.sourceId === options.sourceFilter)
    : validation.issues
  const missingProfiles = selected.filter((s) => !SOURCE_PROFILES[s.id])
  for (const s of missingProfiles) catalogueIssues.push({ sourceId: s.id, message: `${s.id} has no health-check profile in lib/scout/health/sources.ts` })

  const probes = { ...PROBES, ...options.probes }
  const gap = options.queryGapMs ?? 750
  const progress = options.onProgress ?? (() => {})

  const sources = await mapLimit(
    selected.filter((s) => SOURCE_PROFILES[s.id]),
    Math.max(1, options.concurrency ?? 3),
    async (source): Promise<SourceReport> => {
      const profile = SOURCE_PROFILES[source.id]
      const productionTimeoutMs = source.timeoutMs ?? DEFAULT_PRODUCTION_TIMEOUT_MS
      const timeoutMs = options.timeoutMs?.(source) ?? Math.max(30_000, productionTimeoutMs * 2)
      const probe = probes[source.id] ?? adapterProbe
      const controls = validation.controls.filter((c) => c.sourceId === source.id)
      const runs = new Map<string, QueryRun>()

      for (const control of controls) {
        const key = control.query.trim().toLowerCase()
        if (runs.has(key)) continue
        if (runs.size > 0) await sleep(gap)
        progress(`${source.id}: searching "${control.query}"`)
        const requests: RequestRecord[] = []
        const started = Date.now()
        const run: QueryRun = { query: control.query, durationMs: 0, requests }
        try {
          run.result = await withRequestLog(requests, () => probe(source, control.query, AbortSignal.timeout(timeoutMs)))
        } catch (error) {
          run.error = error
        }
        run.durationMs = Date.now() - started
        runs.set(key, run)
      }

      const reports = controls.map((control) => {
        const query = runs.get(control.query.trim().toLowerCase())!
        const evaluation = evaluateControl(profile, control, { result: query.result, error: query.error })
        if (query.result && query.durationMs > productionTimeoutMs) {
          evaluation.notes.push(`search took ${query.durationMs} ms; production times out after ${productionTimeoutMs} ms`)
        }
        return { control, evaluation, query }
      })
      const slow = [...runs.values()].filter((r) => r.result && r.durationMs > productionTimeoutMs)
      const slowNote = slow.length ? `${slow.length} search(es) slower than the ${productionTimeoutMs} ms production timeout` : undefined
      const cov = validation.coverage.find((c) => c.sourceId === source.id)!
      const verdict = sourceVerdict(
        reports.map((r) => r.evaluation),
        { approved: cov.approved, required: cov.required },
        slowNote,
      )
      progress(`${source.id}: ${verdict.status}`)
      return {
        sourceId: source.id,
        sourceName: source.name,
        profile,
        status: verdict.status,
        reasons: verdict.reasons,
        coverage: { approved: cov.approved, required: cov.required },
        productionTimeoutMs,
        controls: reports,
      }
    },
  )

  const statuses = sources.map((s) => s.status)
  if (catalogueIssues.length) statuses.push('INCOMPLETE')
  return {
    startedAt,
    finishedAt: now().toISOString(),
    ...(options.sourceFilter ? { sourceFilter: options.sourceFilter } : {}),
    status: worstStatus(statuses),
    catalogueIssues,
    sources,
  }
}

/** FAIL and INCOMPLETE runs exit non-zero; WARNING is reported but does not fail the command. */
export const exitCodeFor = (status: HealthStatus) => (status === 'FAIL' || status === 'INCOMPLETE' ? 1 : 0)
