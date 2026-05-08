import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import NewStoreForm from './NewStoreForm'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Add Store',
}

export default async function NewStorePage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)
  const { returnTo } = await searchParams

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Add Store" />

      <NewStoreForm returnTo={returnTo ?? null} />

      <BottomNav />
    </div>
  )
}
