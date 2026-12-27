'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Field'
import { Notice } from '@/components/ui/States'
import { ListGroup, SectionHeader } from '@/components/ui/Surfaces'
import { SCOUT_SEARCH_INTENT, takeSessionValue } from '@/components/ScoutLink'
import { safeNext } from '@/lib/auth-next'
import { route } from '@/lib/routes'
import { queryProblem } from '@/lib/scout/match'
import type { WishlistEntry } from '@/lib/types'
import { recentSearches } from '@/lib/scout-ui/local-state'
import { RECENT_PREVIEW, submitMode } from '@/lib/scout-ui/navigation'
import { recordRecent, removeRecent } from '@/lib/scout-ui/preferences'
import { QUERY_MAX_LENGTH, QUERY_MIN_LENGTH } from '@/lib/scout-ui/stream'
import ScoutResults from './ScoutResults'
import { useScoutSearch } from './useScoutSearch'

const shortcutClass = 'ui-focus flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-ink hover:bg-canvas'

export default function ScoutApp({ wishlist }: { wishlist: WishlistEntry[] }) {
  const router = useRouter()
  const params = useSearchParams()
  const urlQuery = (params.get('q') ?? '').trim()
  const wishId = params.get('wish')
  const returnParam = params.get('returnTo')
  const returnTo = returnParam ? safeNext(returnParam, '/') : null

  const { search, run, clear } = useScoutSearch(urlQuery || null)
  const [input, setInput] = useState(urlQuery)
  const [problem, setProblem] = useState<string | null>(null)
  const [wishes, setWishes] = useState(wishlist)
  // A wish chosen for editing stays the search's origin, for duplicate checks when saving an offer.
  const [editedWish, setEditedWish] = useState<string | null>()
  const [allRecent, setAllRecent] = useState(false)
  const recent = recentSearches.useValue()
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!field.current?.value) field.current?.focus({ preventScroll: true })
  }, [])
  const mode = submitMode(input, search?.state ?? null)
  const disabled = mode === 'searching' || (mode === 'disabled' && (!input.trim() || !queryProblem(input)))

  function start(raw: string, { wish = wishId, refresh = false, arrival = false, submitted = false }: {
    wish?: string | null; refresh?: boolean; arrival?: boolean; submitted?: boolean
  } = {}) {
    const query = raw.trim()
    if (!query) return
    const issue = queryProblem(query) ?? (
      query.length < QUERY_MIN_LENGTH ? `Use at least ${QUERY_MIN_LENGTH} characters.` :
      query.length > QUERY_MAX_LENGTH ? `Shorten your query to ${QUERY_MAX_LENGTH} characters or fewer.` : null
    )
    setProblem(issue)
    setInput(query)
    if (issue) {
      setEditedWish(wish)
      if (!arrival) field.current?.focus()
      return
    }
    if (submitted) field.current?.blur()
    // The search's origin now lives in the URL; a pending Edit query no longer applies.
    setEditedWish(undefined)
    recentSearches.set((list) => recordRecent(list, query))
    if (!arrival) {
      router.replace(route.scout(query, { wish: wish ?? undefined, returnTo: returnTo ?? undefined }), { scroll: false })
      window.scrollTo({ top: 0 })
    }
    run(query, { refresh })
  }

  // Abandons the search, including any results still streaming, but keeps where Scout returns to.
  function clearSearch() {
    clear()
    setInput('')
    setProblem(null)
    setEditedWish(undefined)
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
    start(urlQuery, { arrival: true })
    // Runs on arrival only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const wishShortcuts = wishes.filter((entry) => entry.text.trim().length >= QUERY_MIN_LENGTH)
  const recentShown = allRecent ? recent : recent.slice(0, RECENT_PREVIEW)

  return (
    <main className="max-w-2xl mx-auto px-4 pt-4 space-y-3">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (disabled) return
          start(input, { wish: editedWish === undefined ? wishId : editedWish, refresh: mode === 'refresh', submitted: true })
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Input
            ref={field}
            type="search"
            value={input}
            onChange={(event) => { setInput(event.target.value); setProblem(null) }}
            placeholder="e.g. Aperol 0.7 l"
            aria-label="Search retailers"
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? 'scout-query-problem' : undefined}
            maxLength={QUERY_MAX_LENGTH}
            enterKeyHint="search"
            autoComplete="off"
            className={`[&::-webkit-search-cancel-button]:appearance-none ${input ? 'pr-11' : ''}`}
          />
          {input && (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear search"
              className="ui-focus absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-xl leading-none text-ink-muted hover:text-ink"
            >
              ×
            </button>
          )}
        </div>
        <Button
          type="submit"
          disabled={disabled}
          aria-busy={mode === 'searching'}
          className="shrink-0"
        >
          {mode === 'searching' && <span aria-hidden="true" className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-200 border-t-white" />}
          {mode === 'refresh' ? 'Refresh' : 'Search'}
        </Button>
      </form>
      {problem && (
        <Notice tone="danger" id="scout-query-problem" role="alert">{problem}</Notice>
      )}
      {problem && search && (
        <p className="text-sm text-ink-muted">Results for “{search.state.query}” are hidden until the query is fixed.</p>
      )}

      {search ? (
        // Kept mounted while hidden so the previous search and its view state survive the correction.
        <div hidden={!!problem}>
          <ScoutResults
            key={search.state.query}
            search={search}
            wishes={wishes}
            fromWishId={wishId}
            currentPath={route.scout(search.state.query, { wish: wishId ?? undefined, returnTo: returnTo ?? undefined })}
            onRefresh={() => run(search.state.query, { refresh: true })}
            onEditQuery={() => {
              field.current?.focus()
              field.current?.select()
            }}
            onWishesChange={setWishes}
          />
        </div>
      ) : (
        <div className="space-y-5 pt-2">
          {recent.length > 0 && (
            <section className="space-y-2">
              <SectionHeader
                title="Recent searches"
                action={(
                  <Button variant="ghost" onClick={() => recentSearches.set([])}>
                    Clear
                  </Button>
                )}
              />
              <ListGroup>
                {recentShown.map((entry) => (
                  <li key={entry.query} className="flex items-center">
                    <button type="button" onClick={() => start(entry.query, { wish: null })} className={`${shortcutClass} min-w-0 flex-1`}>
                      <span aria-hidden="true" className="text-ink-subtle">↻</span>
                      <span className="truncate">{entry.query}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => recentSearches.set((list) => removeRecent(list, entry.query))}
                      aria-label={`Remove ${entry.query} from recent searches`}
                      className="ui-focus flex min-h-11 min-w-11 items-center justify-center rounded-lg text-ink-muted hover:text-ink"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ListGroup>
              {recent.length > RECENT_PREVIEW && (
                <Button variant="ghost"
                  aria-expanded={allRecent}
                  onClick={() => setAllRecent(!allRecent)}
                >
                  {allRecent ? 'Show fewer' : `Show all (${recent.length})`}
                </Button>
              )}
            </section>
          )}

          {wishShortcuts.length > 0 && (
            <section className="space-y-2">
              <SectionHeader title="From your Wishlist" count={wishShortcuts.length} />
              <ListGroup>
                {wishShortcuts.map((entry) => (
                  <li key={entry.id} className="flex items-center">
                    <button type="button" onClick={() => start(entry.text, { wish: entry.id })} className={`${shortcutClass} min-w-0 flex-1`}>
                      <span className="truncate">{entry.text}</span>
                    </button>
                    <Button variant="ghost"
                      onClick={() => {
                        setInput(entry.text)
                        setProblem(null)
                        setEditedWish(entry.id)
                        field.current?.focus()
                      }}
                      aria-label={`Edit query: ${entry.text}`}
                      className="shrink-0"
                    >
                      Edit query
                    </Button>
                  </li>
                ))}
              </ListGroup>
            </section>
          )}

          {recent.length === 0 && wishShortcuts.length === 0 && (
            <p className="py-8 text-center text-sm text-ink-muted">
              Compare current prices at Lithuanian retailers. Only the words you search for are sent to them.
            </p>
          )}
          {recent.length > 0 || wishShortcuts.length > 0 ? (
            <p className="text-center text-xs text-ink-muted">Only the words you search for are sent to retailers.</p>
          ) : null}
        </div>
      )}
    </main>
  )
}
