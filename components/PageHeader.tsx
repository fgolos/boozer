import { ROUTES } from '@/lib/routes'

type Props = {
  title?: string
}

export default function PageHeader({
  title,
}: Props) {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-sm">
      <div className="max-w-lg mx-auto px-4 min-h-11 flex items-center justify-between gap-2">
        {title ? (
          <h1 className="min-w-0 font-bold text-base sm:text-lg text-gray-900">
            {title}
          </h1>
        ) : <div />}

        <div className="flex items-center gap-3">
          <form action={ROUTES.authSignout} method="POST">
            <button
              type="submit"
              className="min-h-11 min-w-11 text-sm text-gray-600 hover:text-gray-900 whitespace-nowrap"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  )
}
