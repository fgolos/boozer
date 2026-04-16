import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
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
      <PageHeader title="🛒 Wishlist" />

      <WishlistPageContent entries={entries ?? []} />

      <BottomNav />
    </div>
  )
}
