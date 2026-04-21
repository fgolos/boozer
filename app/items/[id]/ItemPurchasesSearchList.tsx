'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import PurchaseCard from '@/components/PurchaseCard'
import SectionHeader from '@/components/SectionHeader'
import { comparePurchasesByRecency } from '@/lib/types'
import type { Purchase } from '@/lib/types'

type Props = {
  itemId: string
  itemName: string
  initialPurchases: Purchase[]
}

export default function ItemPurchasesSearchList({
  itemId,
  itemName,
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
      const [{ data: byStore }, { data: byNotes }] = await Promise.all([
        supabase
          .from('purchases')
          .select('*, store:stores!inner(*), item:items(*)')
          .eq('item_id', itemId)
          .ilike('store.name', `%${query}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .eq('item_id', itemId)
          .ilike('notes', `%${query}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
      ])

      const seen = new Set<string>()
      const merged: Purchase[] = []
      for (const purchase of [...(byStore ?? []), ...(byNotes ?? [])]) {
        if (!seen.has(purchase.id)) {
          seen.add(purchase.id)
          merged.push(purchase)
        }
      }

      merged.sort(comparePurchasesByRecency)
      setResults(merged.slice(0, 50))
      setLoading(false)
    }, 300)

    return () => clearTimeout(timer)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, initialPurchases, itemId])

  const handleChange = (val: string) => {
    setQuery(val)
    const base = `/items/${itemId}`
    if (val) {
      router.replace(`${base}?q=${encodeURIComponent(val)}`, { scroll: false })
    } else {
      router.replace(base, { scroll: false })
    }
  }

  return (
    <div>
      <div className="mb-2">
        <SectionHeader
          title="Purchases"
          count={results.length}
          countVariant="badge"
          action={(
            <Link
              href={`/purchases/new?item_id=${itemId}&name=${encodeURIComponent(itemName)}`}
              className="text-xs text-indigo-600 hover:underline"
            >
              Add purchase
            </Link>
          )}
        />
      </div>

      <div className="relative">
        <input
          type="search"
          value={query}
          onChange={(e) => handleChange(e.target.value)}
          placeholder="Search purchases by store, or notes…"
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
              No purchases for this item yet.
            </p>
          )
        ) : (
          results.map((purchase) => (
            <PurchaseCard
              key={purchase.id}
              purchase={purchase}
              context="item"
            />
          ))
        )}
      </div>
    </div>
  )
}
