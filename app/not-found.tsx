import BottomNav from '@/components/BottomNav'
import PageHeader from '@/components/PageHeader'
import { ButtonLink } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/States'
import { PageContainer } from '@/components/ui/Surfaces'
import { ROUTES } from '@/lib/routes'
import { Suspense } from 'react'

export default function NotFound() {
  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader title="Boozer" />
      <PageContainer>
        <EmptyState
          title="Page not found"
          description="This page may have moved, or the entry is no longer available."
          action={<ButtonLink href={ROUTES.home}>Back to Home</ButtonLink>}
        />
      </PageContainer>
      <Suspense><BottomNav /></Suspense>
    </div>
  )
}
