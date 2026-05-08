'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { ROUTES, route } from '@/lib/routes'

export default function BottomNav() {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const currentHref = searchParams.size > 0 ? `${pathname}?${searchParams.toString()}` : pathname

  // Determine [+] href based on current route
  let addHref: string = ROUTES.purchasesNew
  const storeMatch = pathname.match(/^\/stores\/([^/]+)$/)
  const itemMatch = pathname.match(/^\/items\/([^/]+)$/)

  if (pathname === ROUTES.stores) {
    addHref = route.storeNew(currentHref)
  } else if (pathname === ROUTES.items) {
    addHref = route.itemNew(currentHref)
  } else if (storeMatch) {
    addHref = route.purchaseNewWithStore(storeMatch[1], pathname)
  } else if (itemMatch) {
    addHref = route.purchaseNewWithItem(itemMatch[1], pathname)
  } else {
    addHref = route.purchaseNew(currentHref)
  }

  const navItems = [
    { href: ROUTES.home, label: '🏠', title: 'Home' },
    { href: ROUTES.purchases, label: '📋', title: 'Purchases' },
    { href: addHref, label: '+', title: 'Add', isAdd: true },
    { href: ROUTES.stores, label: '🏪', title: 'Stores' },
    { href: ROUTES.items, label: '🍾', title: 'Items' },
  ]

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-50 pb-[env(safe-area-inset-bottom)]">
      <div className="max-w-lg mx-auto flex items-center justify-around h-14 px-2">
        {navItems.map((item) => {
          const isActive =
            !item.isAdd &&
            (item.href === ROUTES.home
              ? pathname === ROUTES.home
              : pathname.startsWith(item.href))

          return (
            <Link
              key={item.href + item.label}
              href={item.href}
              title={item.title}
              className={
                item.isAdd
                  ? 'flex items-center justify-center w-12 h-12 rounded-full bg-indigo-600 text-white text-2xl font-bold shadow-lg active:bg-indigo-700'
                  : `flex flex-col items-center justify-center text-xs gap-0.5 px-3 py-1 rounded-lg transition-colors ${
                      isActive
                        ? 'text-indigo-600'
                        : 'text-gray-500 active:text-indigo-600'
                    }`
              }
            >
              <span className={item.isAdd ? '' : 'text-xl leading-none'}>
                {item.label}
              </span>
              {!item.isAdd && (
                <span className="leading-none">{item.title}</span>
              )}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
