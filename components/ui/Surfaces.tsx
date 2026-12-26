import Link from 'next/link'
import type { ReactNode } from 'react'
import { Badge } from './Badge'

const surface = 'rounded-xl border border-line bg-surface'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`${surface} p-4 ${className}`}>{children}</section>
}

export function ListGroup({ children }: { children: ReactNode }) {
  return <ul className={`${surface} divide-y divide-line`}>{children}</ul>
}

export function ListRow({ href, title, subtitle, aside }: { href: string; title: string; subtitle: ReactNode; aside?: ReactNode }) {
  return (
    <li className="flex min-h-[58px] items-stretch">
      <Link href={href} className="ui-focus flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-4 py-2 hover:bg-canvas">
        <div className="min-w-0 wrap-anywhere">
          <p className="text-base leading-snug font-medium text-ink">{title}</p>
          <p className="text-sm text-ink-muted">{subtitle}</p>
        </div>
        <svg aria-hidden="true" className="size-4 shrink-0 text-ink-subtle" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </Link>
      {aside}
    </li>
  )
}

export function SectionHeader({ title, count }: { title: string; count?: number }) {
  return (
    <div className="flex items-center gap-2">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      {count != null && <Badge>{count}</Badge>}
    </div>
  )
}

export function PageContainer({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`mx-auto max-w-lg px-4 pt-4 pb-8 ${className}`}>{children}</main>
}
