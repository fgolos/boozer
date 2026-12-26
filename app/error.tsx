'use client'

import { Suspense, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import BottomNav from '@/components/BottomNav'
import { Button, ButtonLink } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/States'
import { PageContainer } from '@/components/ui/Surfaces'
import { ROUTES } from '@/lib/routes'

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const pathname = usePathname()
  const showNav = pathname !== ROUTES.login && !pathname.startsWith('/auth/')
  useEffect(() => {
    console.error('Boozer could not render this page', error)
  }, [error])

  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageContainer>
        <EmptyState
          heading="h1"
          title="Could not load this page"
          description="Try again, or return to Home."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={retry}>Try again</Button>
              <ButtonLink href={ROUTES.home} variant="secondary">Back to Home</ButtonLink>
            </div>
          }
        />
      </PageContainer>
      {showNav && <Suspense><BottomNav /></Suspense>}
    </div>
  )
}
