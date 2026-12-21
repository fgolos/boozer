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
  if (pathname === ROUTES.stores) {
    addHref = route.storeNew(currentHref)
  } else if (pathname === ROUTES.items) {
    addHref = route.itemNew(currentHref)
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
              aria-label={item.isAdd ? item.title : undefined}
              className={
                item.isAdd
                  ? 'flex items-center justify-center w-12 h-12 rounded-full bg-indigo-600 text-white shadow-lg active:bg-indigo-700'
                  : `flex flex-col items-center justify-center text-xs gap-0.5 px-3 py-1 rounded-lg transition-colors ${
                      isActive
                        ? 'text-indigo-600'
                        : 'text-gray-500 active:text-indigo-600'
                    }`
              }
            >
              {item.isAdd ? (
                <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round">
                  <path d="M12 6v12M6 12h12" />
                </svg>
              ) : (
                <>
                  <span className="text-xl leading-none">{item.label}</span>
                  <span className="leading-none">{item.title}</span>
                </>
              )}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
