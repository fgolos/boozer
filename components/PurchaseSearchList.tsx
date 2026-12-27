'use client'

import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'
import { createClient } from '@/lib/neon/client'
import type { ItemPplRange, Purchase } from '@/lib/types'
import { buildItemPplRanges, computePricePerLiter, getPurchaseDisplayName, getPurchasePplColor } from '@/lib/types'
import PurchaseCard from '@/components/PurchaseCard'
import PurchaseTable from '@/components/PurchaseTable'
import type { PurchaseTableSortDir, PurchaseTableSortKey } from '@/components/PurchaseTable'
import SectionHeader from '@/components/SectionHeader'
import PriceTierLegend from '@/components/PriceTierLegend'
import ItemPriceReport from '@/components/ItemPriceReport'
import { ROUTES } from '@/lib/routes'

type PurchaseContext = 'default' | 'store' | 'item'
type ViewMode = 'card' | 'table'

const NO_INITIAL_PURCHASES: Purchase[] = []
const VIEW_MODE_STORAGE_KEY = 'boozer:purchases-view-mode'
const subscribe = () => () => {}
const sorts = new Map<string, { key: PurchaseTableSortKey; dir: PurchaseTableSortDir }>()

function preferredMode(key: string): ViewMode {
  try {
    return (sessionStorage.getItem(key) ?? localStorage.getItem(VIEW_MODE_STORAGE_KEY)) === 'table' ? 'table' : 'card'
  } catch {
    return 'card'
  }
}

type Props = {
  initialPurchases?: Purchase[]
  canSearch: boolean
  placeholder: string
  baseHref: string
  buildSearchHref: (query: string) => string
  runSearch: (db: ReturnType<typeof createClient>, searchQuery: string, limit?: number) => Promise<Purchase[]>
  sectionTitle: string | ((hasQuery: boolean) => string)
  sectionAction?: ReactNode
  sectionActionPlacement?: 'right' | 'afterCount' | 'center'
  sectionCountVariant?: 'text' | 'badge'
  purchaseContext?: PurchaseContext
  showSectionWhenNoQuery?: boolean
  gateSectionByResolvedQuery?: boolean
  emptyNoQuery?: ReactNode
  noResultsText?: (query: string) => string
  returnTo?: string
}

export default function PurchaseSearchList({
  initialPurchases = NO_INITIAL_PURCHASES,
  canSearch,
  placeholder,
  baseHref,
  buildSearchHref,
  runSearch,
  sectionTitle,
  sectionAction,
  sectionActionPlacement = 'right',
  sectionCountVariant,
  purchaseContext = 'default',
  showSectionWhenNoQuery = true,
  gateSectionByResolvedQuery = false,
  emptyNoQuery,
  noResultsText = (query) => `No purchases found for "${query}"`,
  returnTo,
}: Props) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const q = searchParams.get('q') ?? ''
  const normalizedQuery = q.trim()
  const hasQuery = normalizedQuery.length > 0

  const [inputValue, setInputValue] = useState(q)
  const deferredInput = useDeferredValue(inputValue)
  const [results, setResults] = useState<Purchase[]>(() => (hasQuery ? [] : initialPurchases))
  const [resolvedQuery, setResolvedQuery] = useState('')
  const [loading, setLoading] = useState(() => hasQuery)
  const [revision, setRevision] = useState(0)
  const [searchError, setSearchError] = useState(false)
  const [itemPplRanges, setItemPplRanges] = useState<Record<string, ItemPplRange>>({})
  const viewKey = `${VIEW_MODE_STORAGE_KEY}:${baseHref}`
  const lastSort = sorts.get(baseHref)
  const preference = useSyncExternalStore(subscribe, () => preferredMode(viewKey), () => 'card' as const)
  const [mode, setMode] = useState<ViewMode>()
  const viewMode = mode ?? preference
  const [sortKey, setSortKey] = useState<PurchaseTableSortKey | null>(lastSort?.key ?? null)
  const [sortDir, setSortDir] = useState<PurchaseTableSortDir>(lastSort?.dir ?? 'desc')

  const lastLocalUrlQueryRef = useRef(q)
  const requestVersionRef = useRef(0)
  const db = useMemo(() => createClient(), [])

  useEffect(() => {
    const refresh = () => {
      requestVersionRef.current++
      setRevision((value) => value + 1)
    }
    window.addEventListener('boozer:data-revision', refresh)
    return () => window.removeEventListener('boozer:data-revision', refresh)
  }, [])

  // Sync URL to input only for external navigation (e.g. back/forward), never our own writes.
  useEffect(() => {
    if (q === lastLocalUrlQueryRef.current) {
      return
    }
    lastLocalUrlQueryRef.current = q
    setInputValue(q)
  }, [q])

  useEffect(() => {
    const timer = setTimeout(() => {
      if (inputValue === lastLocalUrlQueryRef.current) {
        return
      }

      lastLocalUrlQueryRef.current = inputValue
      if (inputValue) {
        router.replace(buildSearchHref(inputValue), { scroll: false })
      } else {
        router.replace(baseHref, { scroll: false })
      }
    }, 300)

    return () => clearTimeout(timer)
  }, [baseHref, buildSearchHref, inputValue, router])

  useEffect(() => {
    const timer = setTimeout(async () => {
      const searchQuery = deferredInput.trim()
      const requestVersion = requestVersionRef.current + 1
      requestVersionRef.current = requestVersion

      if (!searchQuery) {
        setResults(initialPurchases)
        setResolvedQuery('')
        setLoading(false)
        return
      }

      setLoading(true)
      setSearchError(false)
      let nextResults: Purchase[]
      try {
        nextResults = await runSearch(db, searchQuery, viewMode === 'table' ? undefined : 50)
      } catch (error) {
        if (requestVersion !== requestVersionRef.current) {
          return
        }
        console.error('Purchase search failed', error)
        setSearchError(true)
        setLoading(false)
        return
      }

      // Keep only the latest query response so stale async responses cannot overwrite input/results.
      if (requestVersion !== requestVersionRef.current) {
        return
      }

      setResults(nextResults)
      setResolvedQuery(searchQuery)
      setLoading(false)
    }, 300)

    return () => {
      clearTimeout(timer)
      requestVersionRef.current++
    }
  }, [deferredInput, initialPurchases, runSearch, db, viewMode, revision])

  useEffect(() => {
    if (sortKey) sorts.set(baseHref, { key: sortKey, dir: sortDir })
  }, [baseHref, sortKey, sortDir])

  useEffect(() => {
    const itemIds = [...new Set(results.map((purchase) => purchase.item_id).filter(Boolean))]

    if (itemIds.length === 0) {
      return
    }

    let isCancelled = false

    const loadItemRanges = async () => {
      const { data, error } = await db
        .from('purchases')
        .select('item_id, unit_price_eur, unit_volume_ml')
        .in('item_id', itemIds)

      if (isCancelled) {
        return
      }

      if (error) console.error('Could not load purchase price ranges', error)
      setItemPplRanges(buildItemPplRanges(data ?? []))
    }

    loadItemRanges()

    return () => {
      isCancelled = true
    }
  }, [results, db])

  const sortedResults = useMemo(() => {
    if (!sortKey) {
      return results
    }

    const sorted = [...results]
    const nullsLastForAsc = (left: number | null, right: number | null): number => {
      if (left == null && right == null) return 0
      if (left == null) return 1
      if (right == null) return -1
      return left - right
    }

    const compare = (left: Purchase, right: Purchase): number => {
      switch (sortKey) {
        case 'date':
          return left.purchased_at.localeCompare(right.purchased_at)
        case 'item':
          return getPurchaseDisplayName(left).localeCompare(getPurchaseDisplayName(right), undefined, { sensitivity: 'base' })
        case 'category':
          return (left.item?.category ?? '').localeCompare((right.item?.category ?? ''), undefined, { sensitivity: 'base' })
        case 'store':
          return (left.store?.name ?? '').localeCompare((right.store?.name ?? ''), undefined, { sensitivity: 'base' })
        case 'volume':
          return nullsLastForAsc(left.unit_volume_ml, right.unit_volume_ml)
        case 'price':
          return Number(left.unit_price_eur) - Number(right.unit_price_eur)
        case 'quantity':
          return left.quantity - right.quantity
        case 'pricePerLiter':
          return nullsLastForAsc(
            computePricePerLiter(left.unit_price_eur, left.unit_volume_ml),
            computePricePerLiter(right.unit_price_eur, right.unit_volume_ml)
          )
      }
    }

    sorted.sort((left, right) => {
      const direction = sortDir === 'asc' ? 1 : -1
      return compare(left, right) * direction
    })

    return sorted
  }, [results, sortDir, sortKey])

  const purchasePplColorsById = useMemo(() => {
    const colors: Partial<Record<string, string>> = {}
    for (const purchase of sortedResults) {
      const color = getPurchasePplColor(purchase, itemPplRanges)
      if (color) {
        colors[purchase.id] = color
      }
    }
    return colors
  }, [itemPplRanges, sortedResults])

  const toggleViewMode = (nextMode: ViewMode) => {
    setMode(nextMode)
    try {
      sessionStorage.setItem(viewKey, nextMode)
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextMode)
    } catch {
      // The selection still applies in this tab.
    }
  }

  const handleSort = (key: PurchaseTableSortKey) => {
    if (sortKey === key) {
      setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'))
      return
    }

    setSortKey(key)
    setSortDir(key === 'date' ? 'desc' : 'asc')
  }

  const showSearch = hasQuery || canSearch
  const showSectionBase = showSectionWhenNoQuery || hasQuery
  const showSection =
    showSectionBase
    && (!gateSectionByResolvedQuery || !hasQuery || resolvedQuery === normalizedQuery)
  const title = typeof sectionTitle === 'function' ? sectionTitle(hasQuery) : sectionTitle
  const viewToggle = (
    <div className="inline-flex items-center rounded-lg border border-gray-200 bg-white p-0.5">
      <button
        type="button"
        onClick={() => toggleViewMode('card')}
        className={`px-2.5 py-1 text-xs rounded-md ${viewMode === 'card' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:text-gray-900'}`}
      >
        Cards
      </button>
      <button
        type="button"
        onClick={() => toggleViewMode('table')}
        className={`px-2.5 py-1 text-xs rounded-md ${viewMode === 'table' ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:text-gray-900'}`}
      >
        Table
      </button>
    </div>
  )

  const rightAction = sectionActionPlacement === 'right' ? (
    <div className="flex items-center gap-3">
      {sectionAction}
      {viewToggle}
    </div>
  ) : viewToggle

  const afterCountAction = sectionActionPlacement === 'afterCount' ? sectionAction : undefined
  const centerAction = sectionActionPlacement === 'center' ? sectionAction : undefined

  if (!showSearch && !hasQuery) {
    return null
  }

  return (
    <div>
      {purchaseContext === 'item' ? <ItemPriceReport purchases={results} returnTo={returnTo} /> : null}
      {showSearch && (
        <div className="relative">
          <input
            type="search"
            aria-label={placeholder}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={placeholder}
            className="ui-focus min-h-11 w-full rounded-xl border border-line-strong bg-surface py-2 pr-10 pl-3 text-base text-ink placeholder:text-ink-subtle"
            autoComplete="off"
          />
          {loading && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
          )}
        </div>
      )}

      {searchError ? <p role="alert" className="text-sm text-red-600 mt-2">Could not refresh search results. Please try again.</p> : null}

      {showSection && (
        <>
          <div className={`${showSearch ? 'mt-3' : 'mt-0'} mb-2`}>
            <SectionHeader
              title={title}
              count={results.length}
              afterCount={afterCountAction}
              centerAction={centerAction}
              countVariant={sectionCountVariant}
              action={rightAction}
            />
          </div>

          {baseHref === ROUTES.purchases && Object.keys(purchasePplColorsById).length > 0 && (
            <div className="mb-2"><PriceTierLegend /></div>
          )}

          {results.length === 0 && !loading ? (
            hasQuery ? (
              <p className="text-sm text-gray-400 text-center py-4">
                {noResultsText(q)}
              </p>
            ) : (
              emptyNoQuery ?? null
            )
          ) : viewMode === 'table' ? (
            <PurchaseTable
              purchases={sortedResults}
              context={purchaseContext}
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={handleSort}
              returnTo={returnTo}
              pplColorsById={purchasePplColorsById}
            />
          ) : (
            <div className="space-y-3">
              {sortedResults.map((purchase) => (
                <PurchaseCard
                  key={purchase.id}
                  purchase={purchase}
                  context={purchaseContext}
                  returnTo={returnTo}
                  pplColor={purchasePplColorsById[purchase.id]}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
