import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import HeaderAdd from '@/components/HeaderAdd'
import { BAR_BOTTLE_SELECT } from '@/lib/bar'
import { ROUTES } from '@/lib/routes'
import BarList from './BarList'

export const metadata: Metadata = {
  title: 'My Bar',
}

export default async function BarPage() {
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)

  const { data, error } = await db.from('bar_bottles').select(BAR_BOTTLE_SELECT)
  if (error) throw new Error(`Could not load My Bar: ${error.message}`)

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="My Bar" email={user.email} action={<HeaderAdd kind="bottle" />} />
      <BarList bottles={data ?? []} />
      <BottomNav />
    </div>
  )
}
