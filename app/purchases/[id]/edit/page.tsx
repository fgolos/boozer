import { redirect, notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import EditPurchaseForm from './EditPurchaseForm'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Edit Purchase Details',
}

export default async function EditPurchasePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)

  const { data: purchase } = await supabase
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .eq('id', id)
    .single()

  if (!purchase) notFound()

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Edit Purchase Details" />

      <EditPurchaseForm purchase={purchase} />

      <BottomNav />
    </div>
  )
}
