'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { EmptyState, InlineError, Notice } from '@/components/ui/States'
import { loginPath } from '@/lib/auth-next'
import { parseQuery } from '@/lib/scout/match'
import { formatVolume } from '@/lib/scout/normalize'
import { combinePurchaseOptionCards, inSizes, rankOffers, type SortMode } from '@/lib/scout/scoring'
import type { WishlistEntry } from '@/lib/types'
import { excludedKeywords, searchPrefs } from '@/lib/scout-ui/local-state'
import { stableOrder } from '@/lib/scout-ui/offer-display'
import { addKeyword, excludedBy, keywordsFor, removeKeyword, type ScoutPrefs } from '@/lib/scout-ui/preferences'
import { matchPurchase } from '@/lib/scout-ui/purchase-match'
import { allOffers } from '@/lib/scout-ui/stream'
import FiltersPanel from './FiltersPanel'
import OfferCard from './OfferCard'
import SourceList, { sourceIssues } from './SourceList'
import type { ScoutSearch } from './useScoutSearch'
import WishlistAction from './WishlistAction'

const PAGE_SIZE = 20

// Only the last completed search can be recalled, and only in this browser tab.
let lastView: {
  id: number
  sizeFilter: number[]
  storeFilter: string[]
  reveal: boolean
  frozen: string[] | null
  limit: number
} | null = null

type Props = {
  search: ScoutSearch
  wishes: WishlistEntry[]
  fromWishId: string | null
  /** The current Scout URL, to come back here after signing in again. */
  currentPath: string
  onRefresh: () => void
  onEditQuery: () => void
  onWishesChange: (entries: WishlistEntry[]) => void
}

const sameSize = (a: number, b: number) => Math.abs(a - b) < 0.001

function Spinner() {
  return <span aria-hidden="true" className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand-line border-t-brand" />
}

export default function ScoutResults({ search, wishes, fromWishId, currentPath, onRefresh, onEditQuery, onWishesChange }: Props) {
  const { state, references } = search
  const query = state.query
  const parsed = useMemo(() => parseQuery(query || ' '), [query])
  const prefs = searchPrefs.useValue()
  const allKeywords = excludedKeywords.useValue()

  // A size typed in the query is an explicit, visible and removable constraint.
  const [restored] = useState(() => lastView?.id === search.id ? lastView : null)
  const [sizeFilter, setSizeFilter] = useState<number[]>(() => restored?.sizeFilter ?? (parsed.size ? [parsed.size.volumeL] : []))
  const [storeFilter, setStoreFilter] = useState<string[]>(restored?.storeFilter ?? [])
  const [reveal, setReveal] = useState(restored?.reveal ?? false)
  const [frozen, setFrozen] = useState<string[] | null>(restored?.frozen ?? null)
  const [limit, setLimit] = useState(restored?.limit ?? PAGE_SIZE)
  useEffect(() => {
    if (state.done) lastView = { id: search.id, sizeFilter, storeFilter, reveal, frozen, limit }
  }, [state.done, search.id, sizeFilter, storeFilter, reveal, frozen, limit])
  const [panel, setPanel] = useState<'filters' | 'sources' | null>(null)
  const [openWish, setOpenWish] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ key: string; text: string } | null>(null)

  // A refresh is a new search of the same query: keep the filters, start the list afresh.
  const [searchId, setSearchId] = useState(search.id)
  if (search.id !== searchId) {
    setSearchId(search.id)
    setFrozen(null)
    setLimit(PAGE_SIZE)
    setOpenWish(null)
    setNotice(null)
  }

  const offers = useMemo(() => allOffers(state), [state])
  const ranked = useMemo(
    () => rankOffers(offers, parsed, { city: prefs.city, sort: prefs.sort, includeShipping: prefs.includeShipping, sizeFilter: [] }),
    [offers, parsed, prefs],
  )
  const cards = useMemo(() => combinePurchaseOptionCards(ranked.exact), [ranked])
  const keywords = useMemo(() => keywordsFor(allKeywords, query), [allKeywords, query])

  const filtered = cards.filter(({ offer }) =>
    inSizes(offer.volumeL, sizeFilter) &&
    (storeFilter.length === 0 || storeFilter.includes(offer.storeId)))
  const tagged = filtered.map((card) => ({ key: card.offer.key, card, excluded: excludedBy(keywords, card.offer.title) }))
  const hiddenCount = tagged.filter((item) => item.excluded).length
  const excludedCountLabel = `${hiddenCount} ${hiddenCount === 1 ? 'offer' : 'offers'}`
  const shown = reveal ? tagged : tagged.filter((item) => !item.excluded)
  const { items, pending } = stableOrder(shown, frozen)

  const sizes = [...ranked.sizes, ...sizeFilter.filter((size) => !ranked.sizes.some((known) => sameSize(known, size)))].sort((a, b) => a - b)
  const stores = [...cards.reduce((map, { offer }) => {
    const known = map.get(offer.storeId)
    map.set(offer.storeId, { id: offer.storeId, name: offer.storeName, count: (known?.count ?? 0) + 1 })
    return map
  }, new Map<string, { id: string; name: string; count: number }>()).values()].sort((a, b) => a.name.localeCompare(b.name))

  const finished = state.sources.filter((source) => source.status !== 'pending').length
  const failed = state.sources.filter((source) => source.status === 'error')
  const issues = sourceIssues(state.sources)
  const sourceById = new Map(state.sources.map((source) => [source.id, source]))
  const filterCount = (sizeFilter.length > 0 ? 1 : 0) + (storeFilter.length > 0 ? 1 : 0) + (keywords.length > 0 ? 1 : 0)

  // While sources are still arriving, the first scroll or touch freezes the order so offers being read do not move.
  const shownKeys = useRef<string[]>([])
  useEffect(() => {
    shownKeys.current = shown.map((item) => item.key)
  })
  const freeze = () => {
    if (!state.done && frozen == null && shown.length > 0) setFrozen(shown.map((item) => item.key))
  }
  useEffect(() => {
    if (state.done) return
    const onScroll = () => {
      if (shownKeys.current.length > 0) setFrozen((current) => current ?? shownKeys.current)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [state.done])

  const relist = () => {
    setFrozen(null)
    setLimit(PAGE_SIZE)
  }
  const setPrefs = (update: Partial<ScoutPrefs>) => {
    searchPrefs.set((current) => ({ ...current, ...update }))
    relist()
  }
  const toggle = <T,>(list: T[], value: T, same: (a: T, b: T) => boolean = Object.is) =>
    list.some((item) => same(item, value)) ? list.filter((item) => !same(item, value)) : [...list, value]
  const clearFilters = () => {
    setSizeFilter([])
    setStoreFilter([])
    relist()
  }

  const sortButton = (mode: SortMode, label: string) => (
    <button
      type="button"
      aria-pressed={prefs.sort === mode}
      onClick={() => setPrefs({ sort: mode })}
      className={`ui-focus min-h-11 rounded-lg px-3 text-sm font-semibold ${prefs.sort === mode ? 'bg-surface text-brand-strong shadow-sm' : 'text-ink-muted'}`}
    >
      {label}
    </button>
  )

  let body: React.ReactNode
  if (state.error && cards.length === 0) {
    body = (
      <div className="space-y-3">
        <InlineError message={state.error} />
        {search.status === 401
          ? <ButtonLink href={loginPath(currentPath)}>Sign in again</ButtonLink>
          : <Button variant="secondary" onClick={onRefresh}>Search again</Button>}
      </div>
    )
  } else if (cards.length === 0 && state.done) {
    const allFailed = state.sources.length > 0 && failed.length === state.sources.length
    const incomplete = issues !== null || finished < state.sources.length
    const coverage = failed.length
      ? `${failed.length} of ${state.sources.length} sources failed, so offers may be missing.`
      : 'Some sources did not finish or reported limitations. Offers may be missing.'
    body = (
      <EmptyState
        title={allFailed ? 'Retailers could not be reached' : incomplete ? 'No matches from available sources' : 'No matching offers'}
        description={allFailed
          ? 'Every source failed. Try again in a moment.'
          : incomplete ? coverage
            : `No retailer listed a product with every word of “${query}”.`}
        action={<Button variant="secondary" onClick={incomplete ? onRefresh : onEditQuery}>
          {incomplete ? 'Search again' : 'Edit query'}
        </Button>}
      />
    )
  } else if (cards.length > 0 && shown.length === 0) {
    const filtering = sizeFilter.length > 0 || storeFilter.length > 0
    const words = keywords.filter((entry) => tagged.some((item) => item.excluded?.id === entry.id)).map((entry) => `“${entry.keyword}”`)
    body = (
      <EmptyState
        title={`All ${cards.length} ${cards.length === 1 ? 'offer is' : 'offers are'} hidden`}
        description={[
          filtering ? 'Your filters hide the offers found.' : null,
          hiddenCount > 0 ? `Excluded ${words.length === 1 ? 'word' : 'words'} ${words.join(', ')} ${words.length === 1 ? 'hides' : 'hide'} ${filtering ? 'the rest' : 'every offer found'}.` : null,
        ].filter(Boolean).join(' ')}
        action={(
          <div className="flex flex-wrap justify-center gap-2">
            {(sizeFilter.length > 0 || storeFilter.length > 0) && (
              <Button variant="secondary" onClick={clearFilters}>Clear filters</Button>
            )}
            {hiddenCount > 0 && (
              <Button variant="secondary" onClick={() => setReveal(true)}>Show excluded</Button>
            )}
          </div>
        )}
      />
    )
  } else if (cards.length === 0) {
    body = <EmptyState title="Searching retailers…" description="Offers appear as retailers respond." />
  } else {
    body = (
      <div className="space-y-3" onPointerDown={freeze}>
        {state.error && <InlineError message={state.error} />}
        {items.slice(0, limit).map(({ key, card, excluded }) => (
          <OfferCard
            key={key}
            card={card}
            includeShipping={prefs.includeShipping}
            sort={prefs.sort}
            sourceName={sourceById.get(card.offer.sourceId)?.name ?? card.offer.sourceId}
            fetchedAt={sourceById.get(card.offer.sourceId)?.fetchedAt}
            purchase={matchPurchase(card.offer, references)}
            excludedWord={excluded?.keyword}
            wishlistOpen={openWish === key}
            onWishlist={() => {
              setNotice(null)
              setOpenWish(openWish === key ? null : key)
            }}
          >
            {openWish === key && (
              <WishlistAction
                offer={card.offer}
                observedAt={sourceById.get(card.offer.sourceId)?.fetchedAt}
                query={query}
                wishes={wishes}
                fromWishId={fromWishId}
                onClose={() => setOpenWish(null)}
                onSaved={(entries, text) => {
                  onWishesChange(entries)
                  setOpenWish(null)
                  setNotice({ key, text: `Saved to Wishlist: “${text}”` })
                }}
              />
            )}
            {notice?.key === key && <Notice role="status">{notice.text}</Notice>}
          </OfferCard>
        ))}
        {items.length > limit && (
          <Button
            variant="secondary"
            onClick={() => setLimit((current) => current + PAGE_SIZE)}
            className="w-full"
          >
            Show more ({items.length - limit})
          </Button>
        )}
      </div>
    )
  }

  return (
    <section className="space-y-2" aria-label="Search results">
      <p className="flex min-h-5 items-center gap-2 text-sm text-ink-muted" aria-live="polite">
        {!state.done && <Spinner />}
        <span>
          <span className="font-semibold text-ink">{shown.length} {shown.length === 1 ? 'offer' : 'offers'}</span>
          {' · '}{finished}/{state.sources.length || '…'} sources
        </span>
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-gray-100 p-0.5" role="group" aria-label="Sort by">
          {sortButton('perL', '€/L')}
          {sortButton('total', '€/bottle')}
        </div>
        <button
          type="button"
          aria-expanded={panel === 'filters'}
          onClick={() => setPanel(panel === 'filters' ? null : 'filters')}
          className={`ui-focus min-h-11 rounded-xl border px-3 text-sm font-semibold ${filterCount > 0 ? 'border-brand-line bg-brand-soft text-brand-strong' : 'border-line-strong bg-surface text-ink'}`}
        >
          Filters{filterCount > 0 ? ` · ${filterCount}` : ''}
        </button>
        <button
          type="button"
          aria-expanded={panel === 'sources'}
          onClick={() => setPanel(panel === 'sources' ? null : 'sources')}
          className={`ui-focus min-h-11 rounded-xl border px-3 text-sm font-semibold ${issues ? 'border-amber-200 bg-warning-soft text-warning' : 'border-line-strong bg-surface text-ink'}`}
        >
          Sources{issues ? ` · ${issues}` : ''}
        </button>
        {sizeFilter.map((size) => (
          <Chip key={size} selected aria-label={`Remove size ${formatVolume(size)}`} onClick={() => { setSizeFilter(toggle(sizeFilter, size, sameSize)); relist() }}>
            {formatVolume(size)} ×
          </Chip>
        ))}
      </div>

      {panel === 'filters' && (
        <FiltersPanel
          sizes={sizes}
          sizeFilter={sizeFilter}
          onToggleSize={(size) => { setSizeFilter(toggle(sizeFilter, size, sameSize)); relist() }}
          onClearSizes={() => { setSizeFilter([]); relist() }}
          stores={stores}
          storeFilter={storeFilter}
          onToggleStore={(id) => { setStoreFilter(toggle(storeFilter, id)); relist() }}
          onClearStores={() => { setStoreFilter([]); relist() }}
          city={prefs.city}
          onCity={(city) => setPrefs({ city })}
          includeShipping={prefs.includeShipping}
          onIncludeShipping={(includeShipping) => setPrefs({ includeShipping })}
          keywords={keywords.map((entry) => ({ entry, hidden: tagged.filter((item) => item.excluded?.id === entry.id).length }))}
          onAddKeyword={(keyword) => { excludedKeywords.set((list) => addKeyword(list, query, keyword)); relist() }}
          onRemoveKeyword={(id) => { excludedKeywords.set((list) => removeKeyword(list, id)); relist() }}
        />
      )}
      {panel === 'sources' && <SourceList sources={state.sources} />}

      {/* Shown only while it hides something; configured words stay listed under Filters. When every offer is
          hidden, the empty state below carries the single reveal action. */}
      {hiddenCount > 0 && shown.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-warning-soft pl-3 text-sm text-warning">
          <span aria-live="polite">
            {reveal ? `Showing ${hiddenCount} excluded ${hiddenCount === 1 ? 'offer' : 'offers'}` : `${excludedCountLabel} hidden`}
          </span>
          <button type="button" onClick={() => setReveal(!reveal)} className="ui-focus min-h-11 shrink-0 rounded-lg px-3 font-semibold">
            {reveal ? 'Hide them' : 'Show them'}
          </button>
        </div>
      )}

      <div className="pt-1">{body}</div>

      {pending > 0 && (
        <div className="pointer-events-none fixed inset-x-0 z-20 flex justify-center" style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' }}>
          <Button
            onClick={relist}
            className="pointer-events-auto shadow-lg"
          >
            Show {pending} new {pending === 1 ? 'offer' : 'offers'}
          </Button>
        </div>
      )}
    </section>
  )
}
