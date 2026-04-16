import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import { Suspense } from 'react'
import NewPurchaseForm from './NewPurchaseForm'

export default async function NewPurchasePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="min-h-screen pb-24">
      <PageHeader title="New Purchase" backHref="/purchases" backLabel="Purchases" />

      <Suspense>
        <NewPurchaseForm />
      </Suspense>

      <BottomNav />
    </div>
  )
}
