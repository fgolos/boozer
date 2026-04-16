import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import ItemsList from './ItemsList'

export default async function ItemsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: items } = await supabase
    .from('items')
    .select('*')
    .order('name')

  return (
    <div className="min-h-screen pb-24">
      <PageHeader title="Items" />

      <ItemsList items={items ?? []} />

      <BottomNav />
    </div>
  )
}
