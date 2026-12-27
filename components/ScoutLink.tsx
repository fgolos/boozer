'use client'

import Link from 'next/link'
import type { ComponentProps } from 'react'

export const SCOUT_OPENED_IN_APP = 'boozer:scout:opened-in-app'
export const SCOUT_SEARCH_INTENT = 'boozer:scout:search-intent'

function queryOf(href: ComponentProps<typeof Link>['href']): string | null {
  const url = typeof href === 'string' ? new URL(href, 'http://boozer.local') : null
  return url?.searchParams.get('q') ?? null
}

/** Reads a one-shot arrival marker, so a later reload, bookmark or typed URL never borrows it. */
export function takeSessionValue(key: string): string | null {
  try {
    const value = window.sessionStorage.getItem(key)
    window.sessionStorage.removeItem(key)
    return value
  } catch {
    return null
  }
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
        onClick?.(event)
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        try {
          window.sessionStorage.setItem(SCOUT_OPENED_IN_APP, '1')
          const query = queryOf(props.href)
          if (query) window.sessionStorage.setItem(SCOUT_SEARCH_INTENT, query)
        } catch {
          // Without session storage, Back is an ordinary link and the search needs one more tap.
        }
      }}
    />
  )
}
