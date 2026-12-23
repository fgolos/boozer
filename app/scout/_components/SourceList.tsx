'use client'

import type { SourceView } from '@/lib/scout-ui/stream'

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
    <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white text-xs shadow-sm">
      {sources.map((source) => (
        <li key={source.id} className="px-3 py-2">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium text-gray-800">{source.name}</span>
            <span className={source.status === 'error' ? 'text-red-700' : source.status === 'pending' ? 'text-gray-400' : 'text-gray-600'}>
              {statusText(source)}
              {source.status !== 'pending' && (
                <span className="text-gray-400">
                  {source.cached ? ' · cached' : source.durationMs != null ? ` · ${(source.durationMs / 1000).toFixed(1)} s` : ''}
                </span>
              )}
            </span>
          </div>
          {source.status === 'error' && source.error && <p className="mt-0.5 text-gray-500 [overflow-wrap:anywhere]">{source.error}</p>}
          {source.warning && <p className="mt-0.5 text-amber-800 [overflow-wrap:anywhere]">{source.warning}</p>}
        </li>
      ))}
    </ul>
  )
}
