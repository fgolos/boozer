import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import BottomNav from '@/components/BottomNav'
import PurchaseCard from '@/components/PurchaseCard'
import StoreDetailHeader from './StoreDetailHeader'

export default async function StoreDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: store }, { data: purchases }] = await Promise.all([
    supabase.from('stores').select('*').eq('id', id).single(),
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .eq('store_id', id)
      .order('purchased_at', { ascending: false }),
  ])

  if (!store) notFound()

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
        <Link href="/stores" className="text-sm text-indigo-500 hover:underline">
          ← Stores
        </Link>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        <StoreDetailHeader store={store} />

        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-gray-800">
            Purchases ({purchases?.length ?? 0})
          </h2>
          <Link
            href={`/purchases/new?store_id=${id}`}
            className="text-xs text-indigo-600 hover:underline"
          >
            + Add
          </Link>
        </div>

        {purchases?.length ? (
          <div className="space-y-3">
            {purchases.map((p) => (
              <Link key={p.id} href={`/purchases/${p.id}/edit`} className="block">
                <PurchaseCard purchase={p} />
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-400 text-center py-8">
            No purchases at this store yet.
          </p>
        )}
      </main>

      <BottomNav />
    </div>
  )
}
