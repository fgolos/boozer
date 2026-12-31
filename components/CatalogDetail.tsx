import { Suspense, type ReactNode } from 'react'
import BottomNav from './BottomNav'
import PageHeader from './PageHeader'
import { ButtonLink } from './ui/Button'
import { PageContainer } from './ui/Surfaces'
import { safeNext } from '@/lib/auth-next'
import { ROUTES } from '@/lib/routes'

export type DetailParams = { q?: string; returnTo?: string; edit?: string }

export function detailLinks(path: string, params: DetailParams, fallback: string) {
  const back = safeNext(params.returnTo, fallback)
  const query = new URLSearchParams()
  if (params.q) query.set('q', params.q)
  if (params.returnTo) query.set('returnTo', back)
  const read = query.size ? `${path}?${query}` : path
  query.set('edit', '1')
  return { read, edit: `${path}?${query}`, back }
}

export default function CatalogDetail({ name, links, summary, children }: {
  name: string
  links: ReturnType<typeof detailLinks>
  summary: ReactNode
  children: ReactNode
}) {
  const origin = links.back.split('?')[0]
  const label = origin === ROUTES.home ? 'Home' : origin === ROUTES.purchases ? 'Purchases'
    : origin === ROUTES.bar ? 'My Bar' : origin.startsWith(`${ROUTES.bar}/`) ? 'Bottle'
    : origin === ROUTES.items || origin === ROUTES.stores ? 'Catalog' : 'Back'
  return (
    <div className="min-h-screen pb-bottom-nav">
      <PageHeader
        back={(
          <ButtonLink href={links.back} replace variant="ghost" className="-ml-3">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m15 5-7 7 7 7" /></svg>
            {label}
          </ButtonLink>
        )}
        action={(
          <ButtonLink href={links.edit} variant="ghost" className="-mr-3">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4" /></svg>
            Edit
          </ButtonLink>
        )}
      />
      <PageContainer size="list" className="space-y-4 has-[table]:max-w-6xl">
        <div className="space-y-2">
          <h1 className="wrap-anywhere text-xl font-bold">{name}</h1>
          {summary}
        </div>
        <Suspense>{children}</Suspense>
      </PageContainer>
      <BottomNav />
    </div>
  )
}
