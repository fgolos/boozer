import Link from 'next/link'

type Props = {
  title?: string
  backHref?: string
  backLabel?: string
  action?: React.ReactNode
  hideSignOut?: boolean
}

export default function PageHeader({
  title,
  backHref,
  backLabel = 'Back',
  action,
  hideSignOut = false,
}: Props) {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/" className="font-bold text-lg text-indigo-600 hover:text-indigo-700 shrink-0">
            🍾 Boozer
          </Link>
          {backHref && (
            <Link href={backHref} className="text-sm text-indigo-500 hover:underline">
              ← {backLabel}
            </Link>
          )}
        </div>

        {title && (
          <h1 className="font-bold text-lg absolute left-1/2 -translate-x-1/2">
            {title}
          </h1>
        )}

        <div className="flex items-center gap-3">
          {action}
          {!hideSignOut && (
            <form action="/auth/signout" method="POST">
              <button
                type="submit"
                className="text-xs text-gray-400 hover:text-gray-600"
              >
                Sign out
              </button>
            </form>
          )}
        </div>
      </div>
    </header>
  )
}
