import type { ReactNode } from 'react'

export function EmptyState({ title, description, action, heading: Heading = 'h2' }: {
  title: string; description?: string; action?: ReactNode; heading?: 'h1' | 'h2'
}) {
  return (
    <section className="space-y-3 rounded-xl border border-line bg-surface px-4 py-6 text-center">
      <Heading className={Heading === 'h1' ? 'text-lg font-bold text-ink' : 'text-base font-semibold text-ink'}>{title}</Heading>
      {description && <p className="text-sm text-ink-muted">{description}</p>}
      {action}
    </section>
  )
}

export function Notice({ children, tone = 'neutral', role, id, className = '' }: {
  children: ReactNode; tone?: 'neutral' | 'brand' | 'warning' | 'danger'; role?: 'alert' | 'status'; id?: string; className?: string
}) {
  const tones = {
    neutral: 'border-line bg-canvas text-ink-muted',
    brand: 'border-brand-line bg-brand-soft text-brand-strong',
    warning: 'border-amber-200 bg-warning-soft text-warning',
    danger: 'border-red-200 bg-danger-soft text-danger',
  }

  return <p id={id} role={role} className={`wrap-anywhere rounded-lg border px-3 py-2 text-sm ${tones[tone]} ${className}`}>{children}</p>
}

export function InlineError({ message, className }: { message: string; className?: string }) {
  return <Notice tone="danger" role="alert" className={className}>{message}</Notice>
}
