import ScoutLink from '@/components/ScoutLink'
import { DevBadge } from '@/components/ui/DevBadge'
import type { ReactNode } from 'react'
import { ROUTES, route } from '@/lib/routes'

type Props = {
  title?: string
  /** Offers the Scout retailer search beside Sign out, returning to this page's path. */
  scout?: string
  /** A contextual return action shown before the title. */
  back?: ReactNode
}

export default function PageHeader({
  title,
  scout,
  back,
}: Props) {
  return (
    <header className="sticky top-0 z-40 bg-white border-b border-gray-200 shadow-sm">
      <div className="max-w-lg mx-auto px-4 min-h-11 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {back}
          {title && (
            <h1 className="min-w-0 truncate font-bold text-base sm:text-lg text-gray-900">
              {title}
            </h1>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <DevBadge />
          {scout && (
            <ScoutLink
              href={route.scout(undefined, { returnTo: scout })}
              className="group flex min-h-11 min-w-11 items-center rounded-xl focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <span className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-sm font-semibold text-indigo-700 group-hover:bg-indigo-100 group-active:bg-indigo-200">
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                Scout
              </span>
            </ScoutLink>
          )}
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
