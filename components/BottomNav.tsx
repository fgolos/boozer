'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useGeo } from '@/lib/context/GeoContext'

export default function BottomNav() {
  const pathname = usePathname()
  const { nearbyStore } = useGeo()

  // Determine [+] href based on current route
  let addHref = '/purchases/new'
  const storeMatch = pathname.match(/^\/stores\/([^/]+)$/)
  const itemMatch = pathname.match(/^\/items\/([^/]+)$/)

  if (pathname === '/stores') {
    addHref = '/stores/new'
  } else if (pathname === '/items') {
    addHref = '/items/new'
  } else if (storeMatch) {
    addHref = `/purchases/new?store_id=${storeMatch[1]}`
  } else if (itemMatch) {
    addHref = `/purchases/new?item_id=${itemMatch[1]}`
  } else if (nearbyStore) {
    addHref = `/purchases/new?store_id=${nearbyStore.id}`
  }

  const navItems = [
    { href: '/', label: '🏠', title: 'Home' },
    { href: '/purchases', label: '📋', title: 'Purchases' },
    { href: addHref, label: '+', title: 'Add', isAdd: true },
    { href: '/stores', label: '🏪', title: 'Stores' },
    { href: '/items', label: '🍾', title: 'Items' },
  ]

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 z-50">
      <div className="max-w-lg mx-auto flex items-center justify-around h-16 px-2">
        {navItems.map((item) => {
          const isActive =
            !item.isAdd &&
            (item.href === '/'
              ? pathname === '/'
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
