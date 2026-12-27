import Link from 'next/link'
import { useId, type ReactNode } from 'react'
import { Badge } from './Badge'

const surface = 'rounded-xl border border-line bg-surface'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`${surface} p-4 ${className}`}>{children}</section>
}

export function ListGroup({ children }: { children: ReactNode }) {
  return <ul className={`${surface} divide-y divide-line`}>{children}</ul>
}

export function ListRow({ href, title, subtitle, action }: {
  href: string
  title: string
  subtitle: ReactNode
  action?: { href: string; label: string; text: string }
}) {
  const id = useId()
  return (
    <li className="relative flex min-h-[58px] items-center justify-between gap-2 rounded-lg px-4 py-2 hover:bg-canvas">
      <Link href={href} aria-labelledby={`${id}-title ${id}-subtitle`} className="ui-focus absolute inset-0 rounded-lg" />
      <div className="min-w-0 wrap-anywhere">
        <p id={`${id}-title`} className="text-base leading-snug font-medium text-ink">{title}</p>
        <div className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
          <span id={`${id}-subtitle`}>{subtitle}</span>
          {action && (
            <a href={action.href} aria-label={action.label} target="_blank" rel="noopener noreferrer"
              className="ui-focus relative -my-0.5 inline-flex min-h-6 min-w-11 items-center justify-center text-brand-strong tabular-nums underline underline-offset-2">
              {action.text}
            </a>
          )}
        </div>
      </div>
      <svg aria-hidden="true" className="size-4 shrink-0 text-ink-subtle" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="m9 6 6 6-6 6" />
      </svg>
    </li>
  )
}

export function SectionHeader({ title, count, action, toggle }: {
  title: string
  count?: number
  action?: ReactNode
  toggle?: { expanded: boolean; controls: string; onClick: () => void; indicator: ReactNode }
}) {
  const badge = count != null ? <Badge>{count}</Badge> : null
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="text-base font-semibold text-ink">
          {toggle ? (
            <button type="button" onClick={toggle.onClick} aria-expanded={toggle.expanded} aria-controls={toggle.controls}
              className="ui-focus flex min-h-11 items-center gap-2 rounded-lg">
              {title}{' '}{badge}{toggle.indicator}
            </button>
          ) : title}
        </h2>
        {!toggle && badge}
      </div>
      {action}
    </div>
  )
}

export function PageContainer({ children, className = '', size = 'form' }: {
  children: ReactNode
  className?: string
  size?: 'form' | 'list'
}) {
  return <main className={`mx-auto px-4 pt-4 pb-8 ${size === 'list' ? 'max-w-2xl' : 'max-w-lg'} ${className}`}>{children}</main>
}
