import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { createClient, getUser } from '@/lib/neon/server'
import PageHeader from '@/components/PageHeader'
import BottomNav from '@/components/BottomNav'
import HeaderAdd from '@/components/HeaderAdd'
import { loadBarBottles } from '@/lib/bar-server'
import { ROUTES } from '@/lib/routes'
import BarList from './BarList'

export const metadata: Metadata = {
  title: 'My Bar',
}

export default async function BarPage() {
  const db = await createClient()
  const user = await getUser()
  if (!user) redirect(ROUTES.login)

  const bottles = await loadBarBottles(db)

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="My Bar" email={user.email} action={<HeaderAdd kind="bottle" />} />
      <BarList bottles={bottles} />
      <BottomNav />
    </div>
  )
}
