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
  itemId: string
  initialPurchases: Purchase[]
}

export default function ItemPurchasesSearchList({
  itemId,
  initialPurchases,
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
      const base = route.itemDetail(itemId)
      if (inputValue) {
        router.replace(route.itemDetailWithQuery(itemId, inputValue), { scroll: false })
      } else {
        router.replace(base, { scroll: false })
      }
    }, 300)

    return () => clearTimeout(timer)
  }, [inputValue, itemId, router])

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!deferredQuery.trim()) {
        setResults(initialPurchases)
        setLoading(false)
        return
      }

      const searchQuery = deferredQuery.trim()
      setLoading(true)
      const [{ data: byStore }, { data: byNotes }] = await Promise.all([
        supabase
          .from('purchases')
          .select('*, store:stores!inner(*), item:items(*)')
          .eq('item_id', itemId)
          .ilike('store.name', `%${searchQuery}%`)
          .order('purchased_at', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(50),
        supabase
          .from('purchases')
          .select('*, store:stores(*), item:items(*)')
          .eq('item_id', itemId)
          .ilike('notes', `%${searchQuery}%`)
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
  }, [deferredQuery, initialPurchases, itemId])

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
            placeholder="Search purchases by store, or notes…"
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
              href={route.purchaseNewWithItem(itemId)}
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
