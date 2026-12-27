'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { ROUTES, route } from '@/lib/routes'
import { useCatalogSection, useTabHref, useTabMemory } from '@/lib/tab-memory'

const icons = {
  Home: 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
  Purchases: 'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21ZM9 8h6M9 12h5',
  Scout: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  Catalog: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  Add: 'M4 12h16M12 4v16',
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
  const purchases = useTabHref(ROUTES.purchases)
  const scout = useTabHref(ROUTES.scout)
  const catalogHref = useTabHref(section, !catalog)
  let add = route.purchaseNew(current)
  if (path === ROUTES.items) add = route.itemNew(current)
  else if (path === ROUTES.stores) add = route.storeNew(current)
  else if (id && section === ROUTES.items) add = route.purchaseNewWithItem(id, current)
  else if (id) add = route.purchaseNewWithStore(id, current)

  function tab(name: Exclude<keyof typeof icons, 'Add'>, href: string, active: boolean) {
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
        {name}
      </Link>
    )
  }

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid h-16 max-w-lg grid-cols-[1fr_1fr_3rem_1fr_1fr] items-center">
        {tab('Home', home, path === ROUTES.home)}
        {tab('Purchases', purchases, path === ROUTES.purchases)}
        <Link href={add} aria-label={path === ROUTES.items ? 'Add item' : path === ROUTES.stores ? 'Add store' : 'Add purchase'}
          className="ui-focus grid size-12 place-items-center rounded-full bg-brand text-white shadow-md active:bg-brand-strong">
          <Icon name="Add" />
        </Link>
        {tab('Scout', scout, path === ROUTES.scout)}
        {tab('Catalog', catalogHref, !!catalog)}
      </div>
    </nav>
  )
}
