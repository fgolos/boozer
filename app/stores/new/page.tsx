import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import NewStoreForm from './NewStoreForm'

export const metadata: Metadata = {
  title: 'Add Store',
}

export default async function NewStorePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="min-h-screen pb-24">
      <PageHeader title="Add Store" backHref="/stores" backLabel="Stores" hideSignOut={true} />

      <NewStoreForm />

      <BottomNav />
    </div>
  )
}
