import type { ReactNode } from 'react'

type SectionHeaderProps = {
  title: string
  count?: number
  afterCount?: ReactNode
  centerAction?: ReactNode
  action?: ReactNode
  as?: 'h2' | 'h3'
  variant?: 'primary' | 'secondary'
  tone?: 'default' | 'amber' | 'indigo'
  countVariant?: 'text' | 'badge'
}

export default function SectionHeader({
  title,
  count,
  afterCount,
  centerAction,
  action,
  as = 'h2',
  variant = 'primary',
  tone = 'default',
  countVariant = 'badge',
}: SectionHeaderProps) {
  const HeadingTag = as

  const headingClassName = (() => {
    if (variant === 'secondary') {
      if (tone === 'amber') return 'text-xs font-semibold text-amber-900'
      if (tone === 'indigo') return 'text-xs font-semibold text-indigo-700'
      return 'text-xs font-semibold text-gray-600'
    }

    if (tone === 'amber') return 'text-sm font-semibold text-amber-900'
    if (tone === 'indigo') return 'text-sm font-semibold text-indigo-700'
    return 'text-sm font-semibold text-gray-800'
  })()

  const countClassName = (() => {
    if (countVariant === 'badge') {
      if (tone === 'amber') return 'inline-flex items-center justify-center rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold px-2 py-0.5'
      if (tone === 'indigo') return 'inline-flex items-center justify-center rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-semibold px-2 py-0.5'
      return 'inline-flex items-center justify-center rounded-full bg-gray-100 text-gray-700 text-[11px] font-semibold px-2 py-0.5'
    }

    if (tone === 'amber') return 'text-xs text-amber-700'
    if (tone === 'indigo') return 'text-xs text-indigo-600'
    return 'text-xs text-gray-500'
  })()

  if (centerAction) {
    return (
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="flex items-center gap-2 min-w-0 justify-self-start">
          <HeadingTag className={headingClassName}>{title}</HeadingTag>
          {typeof count === 'number' && (
            <span className={countClassName}>{count}</span>
          )}
          {afterCount ? <div className="shrink-0">{afterCount}</div> : null}
        </div>
        <div className="justify-self-center">{centerAction}</div>
        <div className="justify-self-end">
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 min-w-0">
        <HeadingTag className={headingClassName}>{title}</HeadingTag>
        {typeof count === 'number' && (
          <span className={countClassName}>{count}</span>
        )}
        {afterCount ? <div className="shrink-0">{afterCount}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  )
}