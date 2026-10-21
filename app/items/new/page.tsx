import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import CancelLink from '@/components/CancelLink'
import NewItemForm from './NewItemForm'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Add Item',
}

export default async function NewItemPage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)
  const { returnTo } = await searchParams
  const cancelHref = returnTo ?? ROUTES.items

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Add Item" leadingAction={<CancelLink href={cancelHref} />} />

      <NewItemForm returnTo={returnTo ?? null} />
    </div>
  )
}
