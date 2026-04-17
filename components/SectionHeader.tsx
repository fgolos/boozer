import type { ReactNode } from 'react'

type SectionHeaderProps = {
  title: string
  count?: number
  action?: ReactNode
  as?: 'h2' | 'h3'
  variant?: 'primary' | 'secondary'
  tone?: 'default' | 'amber' | 'indigo'
}

export default function SectionHeader({
  title,
  count,
  action,
  as = 'h2',
  variant = 'primary',
  tone = 'default',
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
    if (tone === 'amber') return 'text-xs text-amber-700'
    if (tone === 'indigo') return 'text-xs text-indigo-600'
    return 'text-xs text-gray-500'
  })()

  return (
    <div className="flex items-center justify-between gap-3">
      <HeadingTag className={headingClassName}>{title}</HeadingTag>
      <div className="flex items-center gap-2 shrink-0">
        {typeof count === 'number' && (
          <span className={countClassName}>{count}</span>
        )}
        {action}
      </div>
    </div>
  )
}