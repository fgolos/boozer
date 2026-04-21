import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import { Suspense } from 'react'
import PurchasesSearchList from './PurchasesSearchList'

export const metadata: Metadata = {
  title: 'Purchase History',
}

export default async function PurchasesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: purchases } = await supabase
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .order('purchased_at', { ascending: false })
    .order('created_at', { ascending: false })

  return (
    <div className="min-h-screen pb-24">
      <PageHeader
        title="Purchase History"
        action={
          <Link
            href="/purchases/new"
            className="text-sm text-indigo-600 font-medium hover:underline"
          >
            Add purchase
          </Link>
        }
      />

      <main className="max-w-lg mx-auto px-4 pt-4">
        <Suspense>
          <PurchasesSearchList initialPurchases={purchases ?? []} />
        </Suspense>
      </main>

      <BottomNav />
    </div>
  )
}
