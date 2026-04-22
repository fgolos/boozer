import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import NewItemForm from './NewItemForm'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Add Item',
}

export default async function NewItemPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Add Item" />

      <NewItemForm />

      <BottomNav />
    </div>
  )
}
