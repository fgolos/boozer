import Link from 'next/link'
import { ROUTES } from '@/lib/routes'

type Props = {
  title?: string
  action?: React.ReactNode
}

export default function PageHeader({
  title,
  action,
}: Props) {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href={ROUTES.home} className="font-bold text-lg text-indigo-600 hover:text-indigo-700 shrink-0">
            🍾 Boozer
          </Link>
        </div>

        {title && (
          <h1 className="font-bold text-lg absolute left-1/2 -translate-x-1/2">
            {title}
          </h1>
        )}

        <div className="flex items-center gap-3">
          {action}
          <form action={ROUTES.authSignout} method="POST">
            <button
              type="submit"
              className="text-xs text-gray-400 hover:text-gray-600"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  )
}
