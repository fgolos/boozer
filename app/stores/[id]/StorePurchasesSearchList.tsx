'use client'

import { useDeferredValue, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import PurchaseCard from '@/components/PurchaseCard'
import SpendSummary from '@/components/SpendSummary'
import SectionHeader from '@/components/SectionHeader'
import { comparePurchasesByRecency } from '@/lib/types'
import type { Purchase } from '@/lib/types'
import { route } from '@/lib/routes'

type Props = {
  storeId: string
  initialPurchases: Purchase[]
  addPurchaseHref: string
}

export default function StorePurchasesSearchList({
  storeId,
  initialPurchases,
  addPurchaseHref,
}: Props) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const q = searchParams.get('q') ?? ''
  const hasQuery = q.trim().length > 0
  const deferredQuery = useDeferredValue(q)
  const [inputValue, setInputValue] = useState('')
  const [results, setResults] = useState<Purchase[]>(hasQuery ? [] : initialPurchases)
  const [loading, setLoading] = useState(() => hasQuery)
  const supabase = createClient()

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInputValue(q)
  }, [q])

  useEffect(() => {
    const timer = setTimeout(() => {
      const base = route.storeDetail(storeId)
      if (inputValue) {
        router.replace(route.storeDetailWithQuery(storeId, inputValue), { scroll: false })
      } else {
        router.replace(base, { scroll: false })
      }
    }, 300)

    return () => clearTimeout(timer)
  }, [inputValue, router, storeId])

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!deferredQuery.trim()) {
        setResults(initialPurchases)
        setLoading(false)
        return
      }

      const searchQuery = deferredQuery.trim()
      setLoading(true)
      const [{ data: byName }, { data: byItem }, { data: byNotes }, { data: byItemCategory }] = await Promise.all([
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .eq('store_id', storeId)
          .ilike('legacy_name', `%${searchQuery}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on item.name work correctly
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items!inner(*)')
          .eq('store_id', storeId)
          .ilike('item.name', `%${searchQuery}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .eq('store_id', storeId)
          .ilike('notes', `%${searchQuery}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on item.category work correctly
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items!inner(*)')
          .eq('store_id', storeId)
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
  }, [deferredQuery, initialPurchases, storeId])

  const handleChange = (val: string) => {
    setInputValue(val)
  }

  const showSearch = hasQuery || initialPurchases.length > 0

  return (
    <div>
      {showSearch && (
        <div className="relative">
          <input
            type="search"
            value={inputValue}
            onChange={(e) => handleChange(e.target.value)}
            placeholder="Search purchases by item name, item category, or notes…"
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
        <SectionHeader
          title="Purchases"
          count={results.length}
          countVariant="badge"
          action={(
            <Link
              href={addPurchaseHref}
              className="text-xs text-indigo-600 hover:underline"
            >
              Add purchase
            </Link>
          )}
        />
      </div>

      <div className="space-y-3">
        {results.length === 0 && !loading ? (
          q ? (
            <p className="text-sm text-gray-400 text-center py-4">
              No purchases found for &quot;{q}&quot;
            </p>
          ) : (
            <p className="text-sm text-gray-400 text-center py-8">
              No purchases at this store yet.
            </p>
          )
        ) : (
          results.map((p) => <PurchaseCard key={p.id} purchase={p} context="store" />)
        )}
      </div>
    </div>
  )
}
