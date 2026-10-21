import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import PageHeader from '@/components/PageHeader'
import CancelLink from '@/components/CancelLink'
import NewStoreForm from './NewStoreForm'
import { ROUTES } from '@/lib/routes'

export const metadata: Metadata = {
  title: 'Add Store',
}

export default async function NewStorePage({
  searchParams,
}: {
  searchParams: Promise<{ returnTo?: string }>
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect(ROUTES.login)
  const { returnTo } = await searchParams
  const cancelHref = returnTo ?? ROUTES.stores

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Add Store" leadingAction={<CancelLink href={cancelHref} />} />

      <NewStoreForm returnTo={returnTo ?? null} />
    </div>
  )
}
