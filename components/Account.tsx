'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ROUTES } from '@/lib/routes'
import { Button } from './ui/Button'

export default function Account({ email, environment }: { email: string; environment: string }) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const [fallbackOpen, setFallbackOpen] = useState(false)

  useEffect(() => {
    if (!fallbackOpen) return
    function dismiss(event: Event) {
      if (event.target instanceof Node && !trigger.current?.parentElement?.contains(event.target)) setFallbackOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [fallbackOpen])

  return (
    <div onKeyDown={event => {
      if (event.key !== 'Escape') return
      const menu = document.getElementById(id)
      if (fallbackOpen) setFallbackOpen(false)
      else if (menu?.hidePopover && menu.matches(':popover-open')) menu.hidePopover()
      else return
      event.preventDefault()
      trigger.current?.focus()
    }}>
      <button
        ref={trigger}
        aria-label="Account"
        popoverTarget={id}
        aria-expanded={fallbackOpen || undefined}
        onClick={() => {
          if (!('showPopover' in HTMLElement.prototype)) setFallbackOpen(open => !open)
        }}
        className="ui-focus grid size-11 place-items-center rounded-full text-brand-strong"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="size-8 rounded-full bg-brand-soft p-1.5" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      </button>
      <div
        id={id}
        popover="auto"
        className={`fixed inset-auto top-14 right-[max(1rem,50%_-_15rem)] m-0 w-64 max-w-[90vw] space-y-2 rounded-xl border border-line bg-surface p-3 text-sm text-ink shadow-lg ${fallbackOpen ? '' : 'hidden [&:popover-open]:block'}`}
      >
        <p className="wrap-anywhere font-semibold">{email}</p>
        <p className="text-ink-muted">{environment}</p>
        <form action={ROUTES.authSignout} method="POST">
          <Button type="submit" variant="secondary" className="w-full">Sign out</Button>
        </form>
      </div>
    </div>
  )
}
