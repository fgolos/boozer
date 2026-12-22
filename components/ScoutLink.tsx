'use client'

import Link from 'next/link'
import type { ComponentProps } from 'react'

export const SCOUT_OPENED_IN_APP = 'boozer:scout:opened-in-app'
export const SCOUT_SEARCH_INTENT = 'boozer:scout:search-intent'

function queryOf(href: ComponentProps<typeof Link>['href']): string | null {
  const url = typeof href === 'string' ? new URL(href, 'http://boozer.local') : null
  return url?.searchParams.get('q') ?? null
}

/**
 * Marks in-app arrival so Scout's Back can use browser history (restoring the origin's scroll
 * position), and records that the user tapped to search, so only a tap, never a reload or
 * bookmark, starts retailer requests.
 */
export default function ScoutLink({ onClick, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      onClick={(event) => {
        try {
          window.sessionStorage.setItem(SCOUT_OPENED_IN_APP, '1')
          const query = queryOf(props.href)
          if (query) window.sessionStorage.setItem(SCOUT_SEARCH_INTENT, query)
        } catch {
          // Without session storage, Back is an ordinary link and the search needs one more tap.
        }
        onClick?.(event)
      }}
    />
  )
}
