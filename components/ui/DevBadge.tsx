import { Badge } from './Badge'

export function DevBadge({ className = '' }: { className?: string }) {
  if (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== 'dev') return null

  return <Badge tone="warning" className={className} title="Development environment">DEV</Badge>
}
