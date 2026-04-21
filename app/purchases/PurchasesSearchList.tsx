'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import PurchaseCard from '@/components/PurchaseCard'
import EmptyState from '@/components/EmptyState'
import SectionHeader from '@/components/SectionHeader'
import { comparePurchasesByRecency } from '@/lib/types'
import type { Purchase } from '@/lib/types'

type Props = {
  initialPurchases: Purchase[]
}

export default function PurchasesSearchList({ initialPurchases }: Props) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const q = searchParams.get('q') ?? ''
  const [query, setQuery] = useState(q)
  const [results, setResults] = useState<Purchase[]>(
    q ? [] : initialPurchases
  )
  const [loading, setLoading] = useState(false)
  const supabase = createClient()

  useEffect(() => {
    setQuery(q)
    if (!q.trim()) {
      setResults(initialPurchases)
    }
  }, [q, initialPurchases])

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!query.trim()) {
        setResults(initialPurchases)
        setLoading(false)
        return
      }

      setLoading(true)
      const [{ data: byName }, { data: byItem }, { data: byStore }, { data: byNotes }, { data: byItemCategory }] = await Promise.all([
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .ilike('legacy_name', `%${query}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on item.name work correctly
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items!inner(*)')
          .ilike('item.name', `%${query}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on store.name work correctly
        supabase
          .from('purchases')
          .select('*, store:stores!inner(*), item:items(*)')
          .ilike('store.name', `%${query}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .ilike('notes', `%${query}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on item.category work correctly
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items!inner(*)')
          .ilike('item.category', `%${query}%`)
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
  }, [query, initialPurchases])

  const handleChange = (val: string) => {
    setQuery(val)
    if (val) {
      router.replace(`/purchases?q=${encodeURIComponent(val)}`, { scroll: false })
    } else {
      router.replace('/purchases', { scroll: false })
    }
  }

  const hasQuery = query.trim().length > 0
  const sectionTitle = hasQuery ? 'Search Results' : 'Purchases'

  return (
    <div>
      <div className="relative">
        <input
          type="search"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          placeholder="Search purchases by item name, item category, store, or notes…"
          className="w-full border border-gray-300 rounded-xl px-4 py-3 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white shadow-sm"
          autoComplete="off"
        />
        {loading && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
        )}
      </div>

      <div className="mt-4 mb-2">
        <SectionHeader title={sectionTitle} count={results.length} />
      </div>

      <div className="space-y-3">
        {results.length === 0 && !loading ? (
          query ? (
            <p className="text-sm text-gray-400 text-center py-4">
              No purchases found for &quot;{query}&quot;
            </p>
          ) : (
            <EmptyState
              title="No purchases yet"
              description="Start tracking your purchases."
              action={
                <Link
                  href="/purchases/new"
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
