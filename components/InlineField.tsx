import type { InputHTMLAttributes, ReactNode } from 'react'

type Props = InputHTMLAttributes<HTMLInputElement> & { trailing?: ReactNode }

/** A single field with a right-aligned, independently sized accessory. */
export default function InlineField({ trailing, className = '', ...inputProps }: Props) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 focus-within:ring-2 focus-within:ring-indigo-500">
      <input {...inputProps}
        className={`min-w-0 w-0 flex-1 truncate bg-transparent py-2 text-sm focus:text-clip focus:outline-none ${className}`}
      />
      {trailing}
    </div>
  )
}
export const inlineFieldTrailingClass = 'ml-auto shrink-0 max-w-[45%] truncate text-xs'
