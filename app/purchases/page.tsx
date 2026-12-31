import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import HeaderAdd from '@/components/HeaderAdd'
import { Suspense } from 'react'
import PurchasesSearchList from './PurchasesSearchList'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Purchases',
}

export default async function PurchasesPage() {
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)

  const { data: purchases } = await db
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .order('purchased_at', { ascending: false })
    .order('created_at', { ascending: false })

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Purchases" email={user.email} action={<HeaderAdd kind="purchase" />} />

      <main className="mx-auto max-w-2xl px-4 pt-4 has-[table]:max-w-6xl">
        <Suspense>
          <PurchasesSearchList initialPurchases={purchases ?? []} />
        </Suspense>
      </main>

      <BottomNav />
    </div>
  )
}
