type Props = {
  message: string
  className?: string
  compact?: boolean
}

export default function ErrorAlert({ message, className = '', compact = false }: Props) {
  const sizeClasses = compact
    ? 'text-xs px-2.5 py-1.5'
    : 'text-sm px-3 py-2'

  return (
    <p
      role="alert"
      className={`rounded-lg border border-red-200 bg-red-50 text-red-700 ${sizeClasses} ${className}`.trim()}
    >
      {message}
    </p>
  )
}
