import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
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
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
        <h1 className="font-bold text-lg">Items</h1>
      </header>

      <ItemsList items={items ?? []} />

      <BottomNav />
    </div>
  )
}
