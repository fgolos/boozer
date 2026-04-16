import { redirect, notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import BottomNav from '@/components/BottomNav'
import EditPurchaseForm from './EditPurchaseForm'

export default async function EditPurchasePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: purchase } = await supabase
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .eq('id', id)
    .single()

  if (!purchase) notFound()

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
        <h1 className="font-bold text-lg">Edit Purchase</h1>
      </header>

      <EditPurchaseForm purchase={purchase} />

      <BottomNav />
    </div>
  )
}
