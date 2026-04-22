type Props = {
  message: string
  className?: string
  compact?: boolean
}

export default function SuccessAlert({ message, className = '', compact = false }: Props) {
  const sizeClasses = compact
    ? 'text-xs px-2.5 py-1.5'
    : 'text-sm px-3 py-2'

  return (
    <p
      role="status"
      aria-live="polite"
      className={`rounded-lg border border-green-200 bg-green-50 text-green-700 ${sizeClasses} ${className}`.trim()}
    >
      {message}
    </p>
  )
}