import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import NewItemForm from './NewItemForm'

export const metadata: Metadata = {
  title: 'Add Item',
}

export default async function NewItemPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <div className="min-h-screen pb-24">
      <PageHeader title="Add Item" backHref="/items" backLabel="Items" hideSignOut={true} />

      <NewItemForm />

      <BottomNav />
    </div>
  )
}
