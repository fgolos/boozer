import type { ReactNode } from 'react'
import Account from './Account'
import { DevBadge, isDevDeployment } from './ui/DevBadge'

type Props = {
  title?: string
  email?: string
  back?: ReactNode
  action?: ReactNode
}

export default function PageHeader({ title, email, back, action }: Props) {
  const environment = isDevDeployment() ? 'Development' : process.env.VERCEL_ENV === 'production' ? 'Production' : 'Preview'
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface">
      <div className="mx-auto flex h-[51px] max-w-lg items-center justify-between gap-2 px-4">
        <div className="flex min-w-0 items-center gap-2">
          {back}
          {title && <h1 className="truncate text-lg font-bold text-ink">{title}</h1>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <DevBadge />
          {action}
          {email && <Account email={email} environment={environment} />}
        </div>
      </div>
    </header>
  )
}
