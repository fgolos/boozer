import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import BottomNav from '@/components/BottomNav'
import { Suspense } from 'react'
import PurchasesSearchList from './PurchasesSearchList'

export default async function PurchasesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: purchases } = await supabase
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .order('purchased_at', { ascending: false })

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between shadow-sm">
        <h1 className="font-bold text-lg">All Purchases</h1>
        <Link
          href="/purchases/new"
          className="text-sm text-indigo-600 font-medium hover:underline"
        >
          + Add
        </Link>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-4">
        <Suspense>
          <PurchasesSearchList initialPurchases={purchases ?? []} />
        </Suspense>
      </main>

      <BottomNav />
    </div>
  )
}
