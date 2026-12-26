import type { ComponentProps } from 'react'

const tones = {
  neutral: 'bg-gray-100 text-ink-muted',
  brand: 'bg-brand-soft text-brand-strong',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
}

export function Badge({ tone = 'neutral', className = '', ...props }: ComponentProps<'span'> & { tone?: keyof typeof tones }) {
  return <span {...props} className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]} ${className}`} />
}
