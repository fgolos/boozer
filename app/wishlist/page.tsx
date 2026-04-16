import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import BottomNav from '@/components/BottomNav'
import WishlistPageContent from './WishlistPageContent'

export default async function WishlistPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: entries } = await supabase
    .from('wishlist_entries')
    .select('*')
    .order('created_at', { ascending: false })

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
        <h1 className="font-bold text-lg">🛒 Wishlist</h1>
      </header>

      <WishlistPageContent entries={entries ?? []} />

      <BottomNav />
    </div>
  )
}
