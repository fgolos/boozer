import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import BottomNav from '@/components/BottomNav'
import PurchaseCard from '@/components/PurchaseCard'
import EmptyState from '@/components/EmptyState'

export default async function PurchasesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: purchases } = await supabase
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .order('purchased_at', { ascending: false })

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between shadow-sm">
        <h1 className="font-bold text-lg">All Purchases</h1>
        <Link
          href="/purchases/new"
          className="text-sm text-indigo-600 font-medium hover:underline"
        >
          + Add
        </Link>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-4">
        {purchases?.length ? (
          <div className="space-y-3">
            {purchases.map((p) => (
              <Link key={p.id} href={`/purchases/${p.id}/edit`} className="block">
                <PurchaseCard purchase={p} />
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No purchases yet"
            description="Start tracking your purchases."
            action={
              <Link
                href="/purchases/new"
                className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm"
              >
                Add purchase
              </Link>
            }
          />
        )}
      </main>

      <BottomNav />
    </div>
  )
}
