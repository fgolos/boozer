import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import BottomNav from '@/components/BottomNav'
import { Suspense } from 'react'
import NewPurchaseForm from './NewPurchaseForm'

export default async function NewPurchasePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
        <h1 className="font-bold text-lg">New Purchase</h1>
      </header>

      <Suspense>
        <NewPurchaseForm />
      </Suspense>

      <BottomNav />
    </div>
  )
}
