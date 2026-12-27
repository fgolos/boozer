'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import SectionHeader from '@/components/SectionHeader'
import { SCOUT_SEARCH_INTENT, takeSessionValue } from '@/components/ScoutLink'
import { safeNext } from '@/lib/auth-next'
import { route } from '@/lib/routes'
import type { WishlistEntry } from '@/lib/types'
import { recentSearches } from '@/lib/scout-ui/local-state'
import { RECENT_PREVIEW, submitMode } from '@/lib/scout-ui/navigation'
import { recordRecent, removeRecent } from '@/lib/scout-ui/preferences'
import { QUERY_MAX_LENGTH, QUERY_MIN_LENGTH } from '@/lib/scout-ui/stream'
import ScoutResults from './ScoutResults'
import { useScoutSearch } from './useScoutSearch'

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
  const [allRecent, setAllRecent] = useState(false)
  const recent = recentSearches.useValue()
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!field.current?.value) field.current?.focus({ preventScroll: true })
  }, [])
  const mode = submitMode(input, search?.state ?? null)

  function start(raw: string, { wish = wishId, refresh = false }: { wish?: string | null; refresh?: boolean } = {}) {
    const query = raw.trim()
    if (query.length < QUERY_MIN_LENGTH) return
    setInput(query)
    // The search's origin now lives in the URL; a pending Edit query no longer applies.
    setEditedWish(null)
    recentSearches.set((list) => recordRecent(list, query))
    router.replace(route.scout(query, { wish: wish ?? undefined, returnTo: returnTo ?? undefined }), { scroll: false })
    window.scrollTo({ top: 0 })
    run(query, { refresh })
  }

  // Abandons the search, including any results still streaming, but keeps where Scout returns to.
  function clearSearch() {
    clear()
    setInput('')
    setEditedWish(null)
    router.replace(route.scout(undefined, { returnTo: returnTo ?? undefined }), { scroll: false })
    field.current?.focus()
  }

  // Refs survive Strict Mode's simulated remount, whose cleanup aborts the first arrival search.
  const arrivalIntent = useRef<string | null | undefined>(undefined)

  // Retailers are contacted only after a tap: a Scout link records the search the user asked for.
  // Opening, reloading or bookmarking a Scout URL just fills in the query.
  useEffect(() => {
    if (arrivalIntent.current === undefined) arrivalIntent.current = takeSessionValue(SCOUT_SEARCH_INTENT)
    // A search restored from memory is shown instead of searching again.
    if (!urlQuery || search || arrivalIntent.current !== urlQuery) return
    recentSearches.set((list) => recordRecent(list, urlQuery))
    run(urlQuery)
    // Runs on arrival only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const wishShortcuts = wishes.filter((entry) => entry.text.trim().length >= QUERY_MIN_LENGTH)
  const recentShown = allRecent ? recent : recent.slice(0, RECENT_PREVIEW)

  return (
    <main className="max-w-2xl mx-auto px-4 pt-3 space-y-3">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (mode === 'disabled' || mode === 'searching') return
          ;(document.activeElement as HTMLElement | null)?.blur()
          start(input, { wish: editedWish ?? wishId, refresh: mode === 'refresh' })
        }}
      >
        <div className="relative min-w-0 flex-1">
          <input
            ref={field}
            type="search"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="e.g. Aperol 0.7 l"
            aria-label="Search retailers"
            maxLength={QUERY_MAX_LENGTH}
            enterKeyHint="search"
            autoComplete="off"
            className={`w-full rounded-xl border border-gray-300 bg-white py-2.5 pl-4 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 [&::-webkit-search-cancel-button]:appearance-none ${input ? 'pr-11' : 'pr-4'}`}
          />
          {input && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-xl leading-none text-gray-400 hover:text-gray-700"
            >
              ×
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={mode === 'disabled' || mode === 'searching'}
          aria-busy={mode === 'searching'}
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          {mode === 'searching' && <span aria-hidden="true" className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-200 border-t-white" />}
          {mode === 'refresh' ? 'Refresh' : 'Search'}
        </button>
      </form>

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
        <div className="space-y-5 pt-2">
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
                {recentShown.map((entry) => (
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
              {recent.length > RECENT_PREVIEW && (
                <button
                  type="button"
                  aria-expanded={allRecent}
                  onClick={() => setAllRecent(!allRecent)}
                  className="min-h-9 px-1 text-xs font-medium text-indigo-700 hover:text-indigo-900"
                >
                  {allRecent ? 'Show fewer' : `Show all (${recent.length})`}
                </button>
              )}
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
                        field.current?.focus()
                      }}
                      aria-label={`Edit query: ${entry.text}`}
                      className="flex min-h-11 shrink-0 items-center justify-center px-3 text-xs font-medium text-gray-500 hover:text-gray-800"
                    >
                      Edit query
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
        </div>
      )}
    </main>
  )
}
