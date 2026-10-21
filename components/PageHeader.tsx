import { ROUTES } from '@/lib/routes'

type Props = {
  title?: string
  leadingAction?: React.ReactNode
}

export default function PageHeader({
  title,
  leadingAction,
}: Props) {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-2 shadow-sm">
      <div className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className="flex items-center justify-self-start">
          {leadingAction}
        </div>

        {title ? (
          <h1 className="min-w-0 font-bold text-base sm:text-lg text-center">
            {title}
          </h1>
        ) : <div />}

        <div className="flex items-center gap-3 justify-self-end">
          <form action={ROUTES.authSignout} method="POST">
            <button
              type="submit"
              className="min-h-11 text-xs text-gray-400 hover:text-gray-600 whitespace-nowrap"
            >
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  )
}
