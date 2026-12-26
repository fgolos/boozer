import Link from 'next/link'
import type { ComponentProps } from 'react'

const variants = {
  primary: 'bg-brand text-white hover:bg-brand-strong',
  secondary: 'border border-line-strong bg-surface text-ink hover:bg-canvas',
  danger: 'border border-danger text-danger hover:bg-danger-soft',
  ghost: 'text-brand-strong hover:bg-brand-soft',
}

type Style = { variant?: keyof typeof variants }

function classes(variant: keyof typeof variants, className: string) {
  return `ui-focus inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${variants[variant]} ${className}`
}

export function Button({ variant = 'primary', type = 'button', className = '', ...props }: ComponentProps<'button'> & Style) {
  return <button {...props} type={type} className={classes(variant, className)} />
}

export function ButtonLink({ variant = 'primary', className = '', ...props }: ComponentProps<typeof Link> & Style) {
  return <Link {...props} className={classes(variant, className)} />
}
