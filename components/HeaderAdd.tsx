'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { ButtonLink } from './ui/Button'
import { route } from '@/lib/routes'

const actions = {
  purchase: { label: 'Add purchase', href: (returnTo: string) => route.purchaseNew(returnTo) },
  bottle: { label: 'Add bottle', href: (returnTo: string) => route.bottleNew({ returnTo }) },
  item: { label: 'Add item', href: (returnTo: string) => route.itemNew(returnTo) },
  store: { label: 'Add store', href: (returnTo: string) => route.storeNew(returnTo) },
}

/** The page's main Add action. The label collapses to the icon on the narrowest phones. */
export default function HeaderAdd({ kind }: { kind: keyof typeof actions }) {
  const path = usePathname()
  const params = useSearchParams()
  const current = params.size ? `${path}?${params}` : path
  const { label, href } = actions[kind]
  return (
    <ButtonLink href={href(current)} variant="ghost" className="px-2">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M5 12h14M12 5v14" />
      </svg>
      <span className="max-[379px]:sr-only">{label}</span>
    </ButtonLink>
  )
}
