import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import { Suspense } from 'react'
import NewPurchaseForm from './NewPurchaseForm'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Add Purchase',
}

export default async function NewPurchasePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Add Purchase" />

      <Suspense>
        <NewPurchaseForm />
      </Suspense>

      <BottomNav />
    </div>
  )
}
