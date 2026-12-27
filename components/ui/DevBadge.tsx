import { Badge } from './Badge'

export function isDevDeployment() {
  return process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_GIT_COMMIT_REF === 'dev'
}

export function DevBadge({ className = '' }: { className?: string }) {
  if (!isDevDeployment()) return null

  return <Badge tone="warning" className={className} title="Development environment">DEV</Badge>
}
