'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import SectionHeader from '@/components/SectionHeader'
import { SCOUT_OPENED_IN_APP, SCOUT_SEARCH_INTENT } from '@/components/ScoutLink'
import { safeNext } from '@/lib/auth-next'
import { route } from '@/lib/routes'
import type { WishlistEntry } from '@/lib/types'
import { recentSearches } from '@/lib/scout-ui/local-state'
import { recordRecent, removeRecent } from '@/lib/scout-ui/preferences'
import { QUERY_MAX_LENGTH, QUERY_MIN_LENGTH } from '@/lib/scout-ui/stream'
import ScoutResults from './ScoutResults'
import { useScoutSearch } from './useScoutSearch'

function takeSessionValue(key: string): string | null {
  try {
    const value = window.sessionStorage.getItem(key)
    window.sessionStorage.removeItem(key)
    return value
  } catch {
    return null
  }
}

const shortcutClass = 'flex min-h-11 w-full items-center gap-2 px-3 text-left text-sm text-gray-800 hover:bg-gray-50 active:bg-gray-100'

export default function ScoutApp({ wishlist }: { wishlist: WishlistEntry[] }) {
  const router = useRouter()
  const params = useSearchParams()
  const urlQuery = (params.get('q') ?? '').trim()
  const wishId = params.get('wish')
  const returnParam = params.get('returnTo')
  const returnTo = returnParam ? safeNext(returnParam, '/') : null

  const { search, run, clear } = useScoutSearch(urlQuery || null)
  const [input, setInput] = useState(urlQuery)
  const [wishes, setWishes] = useState(wishlist)
  // A wish chosen for editing stays the search's origin, for duplicate checks when saving an offer.
  const [editedWish, setEditedWish] = useState<string | null>(null)
  const recent = recentSearches.useValue()

  function start(raw: string, { wish = wishId }: { wish?: string | null } = {}) {
    const query = raw.trim()
    if (query.length < QUERY_MIN_LENGTH) return
    setInput(query)
    recentSearches.set((list) => recordRecent(list, query))
    router.replace(route.scout(query, { wish: wish ?? undefined, returnTo: returnTo ?? undefined }), { scroll: false })
    window.scrollTo({ top: 0 })
    run(query)
  }

  // Arrival markers are one-shot, so a later reload, bookmark or typed URL never borrows them.
  // Refs survive Strict Mode's simulated remount, whose cleanup aborts the first arrival search.
  const openedInApp = useRef(false)
  const arrivalIntent = useRef<string | null | undefined>(undefined)

  // Retailers are contacted only after a tap: a Scout link records the search the user asked for.
  // Opening, reloading or bookmarking a Scout URL just fills in the query.
  useEffect(() => {
    if (takeSessionValue(SCOUT_OPENED_IN_APP) === '1') openedInApp.current = true
    if (arrivalIntent.current === undefined) arrivalIntent.current = takeSessionValue(SCOUT_SEARCH_INTENT)
    // A search restored from memory is shown instead of searching again.
    if (!urlQuery || search || arrivalIntent.current !== urlQuery) return
    recentSearches.set((list) => recordRecent(list, urlQuery))
    run(urlQuery)
    // Runs on arrival only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function goBack() {
    if (openedInApp.current && window.history.length > 1) router.back()
    else router.push(returnTo ?? '/')
  }

  const wishShortcuts = wishes.filter((entry) => entry.text.trim().length >= QUERY_MIN_LENGTH)

  return (
    <main className="max-w-lg mx-auto px-4 pt-4 space-y-5">
      <div className="space-y-2">
        {returnTo && (
          <button type="button" onClick={goBack} className="-ml-1 flex min-h-11 items-center px-1 text-sm font-medium text-gray-600 hover:text-gray-900">
            ← Back
          </button>
        )}
        <form
          role="search"
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            ;(document.activeElement as HTMLElement | null)?.blur()
            start(input, { wish: editedWish ?? wishId })
          }}
        >
          <div className="relative min-w-0 flex-1">
            <input
              type="search"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Search retailers, e.g. Aperol 0.7 l"
              aria-label="Search retailers"
              maxLength={QUERY_MAX_LENGTH}
              enterKeyHint="search"
              autoComplete="off"
              className="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="submit"
            disabled={input.trim().length < QUERY_MIN_LENGTH}
            className="min-h-11 shrink-0 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
          >
            Search
          </button>
        </form>
        {search && (
          <button
            type="button"
            onClick={() => {
              clear()
              setInput('')
              router.replace(route.scout(undefined, { returnTo: returnTo ?? undefined }), { scroll: false })
            }}
            className="min-h-9 text-xs font-medium text-gray-500 hover:text-gray-800"
          >
            New search
          </button>
        )}
      </div>

      {search ? (
        <ScoutResults
          key={search.state.query}
          search={search}
          wishes={wishes}
          fromWishId={wishId}
          currentPath={route.scout(search.state.query, { wish: wishId ?? undefined, returnTo: returnTo ?? undefined })}
          onRefresh={() => run(search.state.query, { refresh: true })}
          onWishesChange={setWishes}
        />
      ) : (
        <>
          {recent.length > 0 && (
            <section className="space-y-2">
              <SectionHeader
                title="Recent searches"
                action={(
                  <button type="button" onClick={() => recentSearches.set([])} className="min-h-9 px-1 text-xs font-medium text-gray-500 hover:text-gray-800">
                    Clear
                  </button>
                )}
              />
              <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                {recent.slice(0, 8).map((entry) => (
                  <li key={entry.query} className="flex items-center">
                    <button type="button" onClick={() => start(entry.query, { wish: null })} className={`${shortcutClass} min-w-0 flex-1`}>
                      <span aria-hidden="true" className="text-gray-400">↻</span>
                      <span className="truncate">{entry.query}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => recentSearches.set((list) => removeRecent(list, entry.query))}
                      aria-label={`Remove ${entry.query} from recent searches`}
                      className="flex min-h-11 min-w-11 items-center justify-center text-gray-400 hover:text-gray-700"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {wishShortcuts.length > 0 && (
            <section className="space-y-2">
              <SectionHeader title="From your Wishlist" count={wishShortcuts.length} tone="amber" />
              <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                {wishShortcuts.map((entry) => (
                  <li key={entry.id} className="flex items-center">
                    <button type="button" onClick={() => start(entry.text, { wish: entry.id })} className={`${shortcutClass} min-w-0 flex-1`}>
                      <span aria-hidden="true">⭐</span>
                      <span className="truncate">{entry.text}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setInput(entry.text)
                        setEditedWish(entry.id)
                      }}
                      aria-label={`Edit ${entry.text} before searching`}
                      className="flex min-h-11 min-w-11 items-center justify-center text-xs font-medium text-gray-500 hover:text-gray-800"
                    >
                      Edit
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {recent.length === 0 && wishShortcuts.length === 0 && (
            <p className="py-8 text-center text-sm text-gray-500">
              Compare current prices at Lithuanian retailers. Only the words you search for are sent to them.
            </p>
          )}
          {recent.length > 0 || wishShortcuts.length > 0 ? (
            <p className="text-center text-xs text-gray-400">Only the words you search for are sent to retailers.</p>
          ) : null}
        </>
      )}
    </main>
  )
}
