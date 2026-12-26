import type { ComponentProps } from 'react'

export function Chip({ selected, ...props }: Omit<ComponentProps<'button'>, 'className' | 'type' | 'aria-pressed'> & { selected: boolean }) {
  return (
    <button
      {...props}
      type="button"
      aria-pressed={selected}
      className={`ui-focus min-h-11 min-w-11 rounded-lg border px-2 text-sm font-semibold ${
        selected ? 'border-brand bg-brand text-white' : 'border-line-strong bg-surface text-ink hover:bg-canvas'
      }`}
    />
  )
}
