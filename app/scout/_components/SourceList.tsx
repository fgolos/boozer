'use client'

import type { SourceView } from '@/lib/scout-ui/stream'
import { ListGroup } from '@/components/ui/Surfaces'

const FAILURE_TEXT: Record<string, string> = {
  access: 'Blocked by the retailer',
  timeout: 'Timed out',
  http: 'Retailer error',
  transport: 'Network error',
  format: 'Unexpected response',
  structure: 'Unexpected page layout',
  parser: 'Could not read results',
  unknown: 'Failed',
}

export function sourceIssues(sources: SourceView[]): string | null {
  const failed = sources.filter((source) => source.status === 'error').length
  const warned = sources.filter((source) => source.status === 'ok' && source.warning).length
  const parts = [failed ? `${failed} failed` : null, warned ? `${warned} with warnings` : null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

function statusText(source: SourceView): string {
  if (source.status === 'pending') return 'Searching…'
  if (source.status === 'error') return FAILURE_TEXT[source.errorKind ?? 'unknown'] ?? 'Failed'
  return `${source.count} ${source.count === 1 ? 'offer' : 'offers'}`
}

/** One row per source, collapsed by default so status never pushes offers down. */
export default function SourceList({ sources }: { sources: SourceView[] }) {
  return (
    <ListGroup>
      {sources.map((source) => (
        <li key={source.id} className="px-3 py-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="font-medium text-ink">{source.name}</span>
            <span className={source.status === 'error' ? 'text-danger' : 'text-ink-muted'}>
              {statusText(source)}
              {source.status !== 'pending' && (
                <span className="text-xs text-ink-muted">
                  {source.cached ? ' · cached' : source.durationMs != null ? ` · ${(source.durationMs / 1000).toFixed(1)} s` : ''}
                </span>
              )}
            </span>
          </div>
          {source.status === 'error' && source.error && <p className="mt-0.5 text-ink-muted wrap-anywhere">{source.error}</p>}
          {source.warning && <p className="mt-0.5 text-warning wrap-anywhere">{source.warning}</p>}
        </li>
      ))}
    </ListGroup>
  )
}
