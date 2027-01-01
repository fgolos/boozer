import type { InputHTMLAttributes, ReactNode } from 'react'
import { inputTextClass } from '@/components/ui/Field'

type Props = InputHTMLAttributes<HTMLInputElement> & { trailing?: ReactNode }

/** A single field with a right-aligned, independently sized accessory. */
export default function InlineField({ trailing, className = '', ...inputProps }: Props) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 outline-brand outline-offset-2 has-[>input:focus-visible]:outline-2">
      <input
        {...inputProps}
        className={`${inputTextClass} w-0 flex-1 truncate rounded-lg bg-transparent py-2 outline-none focus:text-clip ${className}`}
      />
      {trailing}
    </div>
  )
}
export const inlineFieldTrailingClass = 'ml-auto min-h-6 max-w-[45%] shrink-0 truncate text-sm leading-6'
