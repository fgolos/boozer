import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import { Suspense } from 'react'
import PurchasesSearchList from './PurchasesSearchList'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Purchase History',
}

export default async function PurchasesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)

  const { data: purchases } = await supabase
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .order('purchased_at', { ascending: false })
    .order('created_at', { ascending: false })

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Purchase History" />

      <main className="max-w-lg mx-auto px-4 pt-4">
        <Suspense>
          <PurchasesSearchList initialPurchases={purchases ?? []} />
        </Suspense>
      </main>

      <BottomNav />
    </div>
  )
}
