'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import PurchaseCard from '@/components/PurchaseCard'
import type { Purchase } from '@/lib/types'

type Props = {
  storeId: string
  initialPurchases: Purchase[]
}

export default function StorePurchasesSearchList({
  storeId,
  initialPurchases,
}: Props) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const q = searchParams.get('q') ?? ''
  const [query, setQuery] = useState(q)
  const [results, setResults] = useState<Purchase[]>(q ? [] : initialPurchases)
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
      const [{ data: byName }, { data: byItem }, { data: byNotes }, { data: byItemCategory }] = await Promise.all([
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .eq('store_id', storeId)
          .ilike('raw_name', `%${query}%`)
          .order('purchased_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on item.name work correctly
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items!inner(*)')
          .eq('store_id', storeId)
          .ilike('item.name', `%${query}%`)
          .order('purchased_at', { ascending: false })
          .limit(50),
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .eq('store_id', storeId)
          .ilike('notes', `%${query}%`)
          .order('purchased_at', { ascending: false })
          .limit(50),
        // !inner forces an inner join so PostgREST filters on item.category work correctly
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items!inner(*)')
          .eq('store_id', storeId)
          .ilike('item.category', `%${query}%`)
          .order('purchased_at', { ascending: false })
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

      merged.sort((a, b) => b.purchased_at.localeCompare(a.purchased_at))
      setResults(merged.slice(0, 50))
      setLoading(false)
    }, 300)

    return () => clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, initialPurchases, storeId])

  const handleChange = (val: string) => {
    setQuery(val)
    const base = `/stores/${storeId}`
    if (val) {
      router.replace(`${base}?q=${encodeURIComponent(val)}`, { scroll: false })
    } else {
      router.replace(base, { scroll: false })
    }
  }

  return (
    <div>
      <div className="relative">
        <input
          type="search"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          placeholder="Search purchases by name, notes, or item category…"
          className="w-full border border-gray-300 rounded-xl px-4 py-3 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white shadow-sm"
          autoComplete="off"
        />
        {loading && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
        )}
      </div>

      <div className="mt-4 space-y-3">
        {results.length === 0 && !loading ? (
          query ? (
            <p className="text-sm text-gray-400 text-center py-4">
              No purchases found for &quot;{query}&quot;
            </p>
          ) : (
            <p className="text-sm text-gray-400 text-center py-8">
              No purchases at this store yet.
            </p>
          )
        ) : (
          results.map((p) => <PurchaseCard key={p.id} purchase={p} />)
        )}
      </div>
    </div>
  )
}
