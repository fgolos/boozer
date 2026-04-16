import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import BottomNav from '@/components/BottomNav'
import PurchaseCard from '@/components/PurchaseCard'
import LinkSuggestions from '@/components/LinkSuggestions'
import ItemDetailHeader from './ItemDetailHeader'

export default async function ItemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: item }, { data: purchases }] = await Promise.all([
    supabase.from('items').select('*').eq('id', id).single(),
    supabase
      .from('purchases')
      .select('*, store:stores(*), item:items(*)')
      .eq('item_id', id)
      .order('purchased_at', { ascending: false }),
  ])

  if (!item) notFound()

  // Suggestion: unlinked purchases where raw_name ilike item.name
  const { data: suggestions } = await supabase
    .from('purchases')
    .select('*, store:stores(*), item:items(*)')
    .ilike('raw_name', `%${item.name}%`)
    .is('item_id', null)
    .order('purchased_at', { ascending: false })
    .limit(10)

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-40 bg-white border-b border-gray-200 px-4 py-3 shadow-sm">
        <Link href="/items" className="text-sm text-indigo-500 hover:underline">
          ← Items
        </Link>
      </header>

      <main className="max-w-lg mx-auto px-4 pt-4 space-y-4">
        <ItemDetailHeader item={item} />

        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-gray-800">
            Purchase history ({purchases?.length ?? 0})
          </h2>
          <Link
            href={`/purchases/new?item_id=${id}&name=${encodeURIComponent(item.name)}`}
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
          <p className="text-sm text-gray-400 text-center py-4">
            No purchases linked to this item.
          </p>
        )}

        <LinkSuggestions itemId={id} suggestions={suggestions ?? []} />
      </main>

      <BottomNav />
    </div>
  )
}
