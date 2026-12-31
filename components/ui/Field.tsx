import { useId, type ComponentProps, type ReactNode } from 'react'

export const inputTextClass = 'min-w-0 min-h-11 text-base text-ink placeholder:text-ink-subtle'
const fieldClass = `ui-focus w-full rounded-xl border border-line-strong bg-surface px-3 py-2 ${inputTextClass}`

export function Label({ className = '', ...props }: ComponentProps<'label'>) {
  return <label {...props} className={`block text-sm font-medium text-ink-muted ${className}`} />
}

export function Field({ id, label, children }: { id: string; label: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  )
}

export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input {...props} className={`${fieldClass} ${className}`} />
}

export function Textarea({ className = '', ...props }: ComponentProps<'textarea'>) {
  return <textarea {...props} className={`block ${fieldClass} ${className}`} />
}

export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return <select {...props} className={`${fieldClass} ${className}`} />
}

export function SearchField({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  const id = useId()

  return (
    <div>
      <Label htmlFor={id} className="sr-only">{label}</Label>
      <Input {...props} id={id} type="search" />
    </div>
  )
}
