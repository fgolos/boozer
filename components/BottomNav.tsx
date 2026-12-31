'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { ROUTES } from '@/lib/routes'
import { useCatalogSection, useTabHref, useTabMemory } from '@/lib/tab-memory'

const icons = {
  Home: 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
  'My Bar': 'M10 2h4v4l2 3v12H8V9l2-3ZM8 13h8',
  Purchases: 'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21ZM9 8h6M9 12h5',
  Scout: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  Catalog: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
}

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[name]} />
    </svg>
  )
}

export default function BottomNav() {
  const path = usePathname()
  const params = useSearchParams()
  const current = params.size ? `${path}?${params}` : path
  useTabMemory(path, current)
  const lastSection = useCatalogSection()
  const catalog = /^\/(items|stores)(?:\/([^/]+))?$/.exec(path)
  const section = catalog ? `/${catalog[1]}` : lastSection
  const id = catalog?.[2]
  const home = useTabHref(ROUTES.home)
  const bar = useTabHref(ROUTES.bar)
  const purchases = useTabHref(ROUTES.purchases)
  const scout = useTabHref(ROUTES.scout)
  const catalogHref = useTabHref(section, !catalog)

  function tab(name: keyof typeof icons, href: string, active: boolean) {
    const atRoot = active && !id
    return (
      <Link
        href={atRoot ? current : href}
        aria-current={active ? 'page' : undefined}
        onNavigate={atRoot ? event => {
          event.preventDefault()
          window.scrollTo({ top: 0 })
          if (name === 'Scout') document.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
        } : undefined}
        className={`ui-focus flex min-h-12 flex-col items-center justify-center rounded-xl text-xs ${active ? 'font-semibold text-brand-strong' : 'text-ink-muted hover:text-brand-strong'}`}
      >
        <span className={`grid h-7 w-12 place-items-center rounded-full ${active ? 'bg-brand-soft' : ''}`}><Icon name={name} /></span>
        <span className="whitespace-nowrap">{name}</span>
      </Link>
    )
  }

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center">
        {tab('Home', home, path === ROUTES.home)}
        {tab('My Bar', bar, path === ROUTES.bar)}
        {tab('Purchases', purchases, path === ROUTES.purchases)}
        {tab('Scout', scout, path === ROUTES.scout)}
        {tab('Catalog', catalogHref, !!catalog)}
      </div>
    </nav>
  )
}
