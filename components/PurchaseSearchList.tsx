'use client'

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Purchase } from '@/lib/types'
import PurchaseCard from '@/components/PurchaseCard'
import SectionHeader from '@/components/SectionHeader'
import SpendSummary from '@/components/SpendSummary'

type PurchaseContext = 'default' | 'store' | 'item'

const NO_INITIAL_PURCHASES: Purchase[] = []

type Props = {
  initialPurchases?: Purchase[]
  canSearch: boolean
  placeholder: string
  baseHref: string
  buildSearchHref: (query: string) => string
  runSearch: (supabase: ReturnType<typeof createClient>, searchQuery: string) => Promise<Purchase[]>
  sectionTitle: string | ((hasQuery: boolean) => string)
  sectionAction?: ReactNode
  sectionCountVariant?: 'text' | 'badge'
  includeSpendSummary?: boolean
  purchaseContext?: PurchaseContext
  showSectionWhenNoQuery?: boolean
  gateSectionByResolvedQuery?: boolean
  emptyNoQuery?: ReactNode
  noResultsText?: (query: string) => string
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
  sectionCountVariant,
  includeSpendSummary = false,
  purchaseContext = 'default',
  showSectionWhenNoQuery = true,
  gateSectionByResolvedQuery = false,
  emptyNoQuery,
  noResultsText = (query) => `No purchases found for "${query}"`,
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

  const lastLocalUrlQueryRef = useRef(q)
  const requestVersionRef = useRef(0)
  const supabase = useMemo(() => createClient(), [])

  // Sync URL to input only for external navigation (e.g. back/forward), never our own writes.
  useEffect(() => {
    if (q === lastLocalUrlQueryRef.current) {
      return
    }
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
      const nextResults = await runSearch(supabase, searchQuery)

      // Keep only the latest query response so stale async responses cannot overwrite input/results.
      if (requestVersion !== requestVersionRef.current) {
        return
      }

      setResults(nextResults)
      setResolvedQuery(searchQuery)
      setLoading(false)
    }, 300)

    return () => clearTimeout(timer)
  }, [deferredInput, initialPurchases, runSearch, supabase])

  const showSearch = hasQuery || canSearch
  const showSectionBase = showSectionWhenNoQuery || hasQuery
  const showSection =
    showSectionBase
    && (!gateSectionByResolvedQuery || !hasQuery || resolvedQuery === normalizedQuery)
  const title = typeof sectionTitle === 'function' ? sectionTitle(hasQuery) : sectionTitle

  if (!showSearch && !hasQuery) {
    return null
  }

  return (
    <div>
      {showSearch && (
        <div className="relative">
          <input
            type="search"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={placeholder}
            className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white shadow-sm"
            autoComplete="off"
          />
          {loading && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
          )}
        </div>
      )}

      {includeSpendSummary ? <SpendSummary purchases={results} /> : null}

      {showSection && (
        <>
          <div className={`${showSearch ? 'mt-3' : 'mt-0'} mb-2`}>
            <SectionHeader
              title={title}
              count={results.length}
              countVariant={sectionCountVariant}
              action={sectionAction}
            />
          </div>

          <div className="space-y-3">
            {results.length === 0 && !loading ? (
              hasQuery ? (
                <p className="text-sm text-gray-400 text-center py-4">
                  {noResultsText(q)}
                </p>
              ) : (
                emptyNoQuery ?? null
              )
            ) : (
              results.map((purchase) => (
                <PurchaseCard
                  key={purchase.id}
                  purchase={purchase}
                  context={purchaseContext}
                />
              ))
            )}
          </div>
        </>
      )}
    </div>
  )
}
