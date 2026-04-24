'use client'

import { useDeferredValue, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import PurchaseCard from '@/components/PurchaseCard'
import EmptyState from '@/components/EmptyState'
import SpendSummary from '@/components/SpendSummary'
import SectionHeader from '@/components/SectionHeader'
import { comparePurchasesByRecency } from '@/lib/types'
import type { Purchase } from '@/lib/types'
import { ROUTES, route } from '@/lib/routes'

type Props = {
  initialPurchases: Purchase[]
}

export default function PurchasesSearchList({ initialPurchases }: Props) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const q = searchParams.get('q') ?? ''
  const hasQuery = q.trim().length > 0
  const deferredQuery = useDeferredValue(q)
  const [inputValue, setInputValue] = useState('')
  const [results, setResults] = useState<Purchase[]>(() => (hasQuery ? [] : initialPurchases))
  const [loading, setLoading] = useState(() => hasQuery)
  const supabase = createClient()

  // Sync URL param to local state (for browser back/forward and external changes)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInputValue(q)
  }, [q])

  // Debounce URL updates based on input value (don't update URL on every keystroke)
  useEffect(() => {
    const timer = setTimeout(() => {
      if (inputValue) {
        router.replace(route.purchasesWithQuery(inputValue), { scroll: false })
      } else {
        router.replace(ROUTES.purchases, { scroll: false })
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [inputValue, router])

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!deferredQuery.trim()) {
        setResults(initialPurchases)
        setLoading(false)
        return
      }

      const searchQuery = deferredQuery.trim()
      setLoading(true)
      const [{ data: byName }, { data: byItem }, { data: byStore }, { data: byNotes }, { data: byItemCategory }] = await Promise.all([
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .ilike('legacy_name', `%${searchQuery}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on item.name work correctly
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items!inner(*)')
          .ilike('item.name', `%${searchQuery}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on store.name work correctly
        supabase
          .from('purchases')
          .select('*, store:stores!inner(*), item:items(*)')
          .ilike('store.name', `%${searchQuery}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .ilike('notes', `%${searchQuery}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on item.category work correctly
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items!inner(*)')
          .ilike('item.category', `%${searchQuery}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
      ])

      const seen = new Set<string>()
      const merged: Purchase[] = []
      for (const p of [
        ...(byName ?? []),
        ...(byItem ?? []),
        ...(byStore ?? []),
        ...(byNotes ?? []),
        ...(byItemCategory ?? []),
      ]) {
        if (!seen.has(p.id)) {
          seen.add(p.id)
          merged.push(p)
        }
      }

      merged.sort(comparePurchasesByRecency)
      setResults(merged.slice(0, 50))
      setLoading(false)
    }, 300)

    return () => clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferredQuery])

  const handleChange = (val: string) => {
    setInputValue(val)
  }

  const sectionTitle = hasQuery ? 'Search Results' : 'Purchases'
  const showSearch = hasQuery || initialPurchases.length > 0

  return (
    <div>
      {showSearch && (
        <div className="relative">
          <input
            type="search"
            value={inputValue}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="Search purchases by item name, item category, store, or notes…"
            className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white shadow-sm"
            autoComplete="off"
          />
          {loading && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
          )}
        </div>
      )}

      <SpendSummary purchases={results} />

      <div className={`${showSearch ? 'mt-3' : 'mt-0'} mb-2`}>
        <SectionHeader title={sectionTitle} count={results.length} />
      </div>

      <div className="space-y-3">
        {results.length === 0 && !loading ? (
          q ? (
            <p className="text-sm text-gray-400 text-center py-4">
              No purchases found for &quot;{q}&quot;
            </p>
          ) : (
            <EmptyState
              title="No purchases yet"
              description="Start tracking your purchases."
              action={
                <Link
                  href={ROUTES.purchasesNew}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm"
                >
                  Add purchase
                </Link>
              }
            />
          )
        ) : (
          results.map((p) => <PurchaseCard key={p.id} purchase={p} />)
        )}
      </div>
    </div>
  )
}
