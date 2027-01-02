'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { CatalogSearch } from '@/components/Catalog'
import { Badge } from '@/components/ui/Badge'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Input, Label } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/States'
import { PageContainer } from '@/components/ui/Surfaces'
import { getBottle, updateBottle } from '@/lib/actions/bar'
import {
  BAR_FILTERS, BOTTLE_STATUSES, QUICK_ACTION, STATUS_LABEL, bottleFacts, groupBar, isActive, localDate,
  parseBarFilter, statusChange, statusSummary, type BarBottle, type BarFilter, type BottleState, type BottleStatus,
} from '@/lib/bar'
import { ROUTES, route } from '@/lib/routes'
import { BottleFacts, StatusBadge } from './BottleLabels'

/** Expanded or collapsed Items, kept for the session like list scroll positions. */
const remembered = new Map<string, boolean>()

/** Room the state menu needs below its button, including the bottom navigation, before it opens upwards. */
const MENU_SPACE = 300

type Toast =
  | { kind: 'undo'; text: string; bottle: BarBottle; previous: BottleState }
  | { kind: 'error'; text: string }

type BottleChange = { bottle: BarBottle; next: BottleState; undo?: boolean }

function barHref(query: string, filter: BarFilter) {
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (filter !== 'active') params.set('filter', filter)
  return params.size ? `${ROUTES.bar}?${params}` : ROUTES.bar
}

const stateOf = ({ status, opened_at, finished_at, removal_note }: BarBottle): BottleState =>
  ({ status, opened_at, finished_at, removal_note })

const sameState = (a: BottleState, b: BottleState) =>
  a.status === b.status && a.opened_at === b.opened_at && a.finished_at === b.finished_at && a.removal_note === b.removal_note

function Chevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      className={`shrink-0 text-ink-muted ${open ? 'rotate-180' : ''}`}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

const MENU_ITEM = 'flex min-h-11 w-full items-center px-4 text-left text-sm font-medium outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand'

/** The "…" menu for every state change besides the quick action; Remove comes last, set apart. */
function StateMenu({ bottleId, status, label, disabled, onSelect }: {
  bottleId: string
  status: BottleStatus
  label: string
  disabled: boolean
  onSelect: (status: BottleStatus) => void
}) {
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState<'below' | 'above' | null>(null)
  const triggerId = `state-${bottleId}`
  const menuId = `state-menu-${bottleId}`
  const choices = BOTTLE_STATUSES.filter((choice) => choice !== status && choice !== 'removed')

  useEffect(() => {
    if (!open) return
    wrapper.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    function dismiss(event: Event) {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(null)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  function toggle() {
    if (open || !trigger.current) return setOpen(null)
    setOpen(window.innerHeight - trigger.current.getBoundingClientRect().bottom < MENU_SPACE ? 'above' : 'below')
  }

  function select(choice: BottleStatus) {
    setOpen(null)
    if (choice !== 'removed') trigger.current?.focus()
    onSelect(choice)
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const index = items.findIndex((item) => item === document.activeElement)
    let next: number
    switch (event.key) {
      case 'ArrowDown': next = (index + 1) % items.length; break
      case 'ArrowUp': next = (index - 1 + items.length) % items.length; break
      case 'Home': next = 0; break
      case 'End': next = items.length - 1; break
      case 'Escape':
        event.preventDefault()
        setOpen(null)
        trigger.current?.focus()
        return
      case 'Tab':
        setOpen(null)
        return
      default:
        return
    }
    event.preventDefault()
    items[next]?.focus()
  }

  return (
    <div ref={wrapper} className="relative shrink-0">
      <Button ref={trigger} id={triggerId} variant="secondary" className="px-0 aria-expanded:bg-canvas" disabled={disabled}
        aria-label={label} aria-haspopup="menu" aria-expanded={!!open} aria-controls={open ? menuId : undefined} onClick={toggle}>
        <svg aria-hidden="true" className="text-ink-muted" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
        </svg>
      </Button>
      {open && (
        <div id={menuId} role="menu" aria-labelledby={triggerId} onKeyDown={keyDown}
          className={`absolute right-0 z-30 w-44 rounded-xl border border-line bg-surface py-1 shadow-lg ${open === 'above' ? 'bottom-full mb-1' : 'top-full mt-1'}`}>
          <p aria-hidden="true" className="px-4 pt-1.5 pb-1 text-xs font-medium text-ink-subtle">Change state</p>
          {choices.map((choice) => (
            <button key={choice} type="button" role="menuitem" tabIndex={-1} onClick={() => select(choice)}
              className={`${MENU_ITEM} text-ink hover:bg-canvas focus-visible:bg-brand-soft`}>
              {STATUS_LABEL[choice]}
            </button>
          ))}
          {status !== 'removed' && (
            <>
              <div role="separator" className="my-1 border-t border-line" />
              <button type="button" role="menuitem" tabIndex={-1} onClick={() => select('removed')}
                className={`${MENU_ITEM} text-danger hover:bg-danger-soft focus-visible:bg-danger-soft`}>
                Remove…
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default function BarList({ bottles: loaded }: { bottles: BarBottle[] }) {
  const params = useSearchParams()
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [filter, setFilter] = useState(() => parseBarFilter(params.get('filter')))
  const [bottles, setBottles] = useState(loaded)
  const [previousLoaded, setPreviousLoaded] = useState(loaded)
  if (loaded !== previousLoaded) {
    setPreviousLoaded(loaded)
    setBottles(loaded)
  }
  const [keep, setKeep] = useState<ReadonlySet<string>>(() => new Set())
  const [expanded, setExpanded] = useState(() => new Map(remembered))
  const [autoClosed, setAutoClosed] = useState<string | null>(null)
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set())
  const [unconfirmed, setUnconfirmed] = useState<ReadonlyMap<string, BottleChange>>(() => new Map())
  const inFlight = useRef(new Set<string>())
  const [removing, setRemoving] = useState<{ id: string; reason: string } | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 10_000)
    return () => clearTimeout(timer)
  }, [toast])

  // Keep the whole Remove panel, including its buttons, clear of the bottom navigation.
  const removingId = removing?.id
  useEffect(() => {
    if (removingId) document.getElementById(`remove-form-${removingId}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [removingId])

  const returnTo = barHref(query, filter)
  const categories = groupBar(bottles, filter, query, keep)
  const items = categories.flatMap((category) => category.items)
  const autoOpen = query.trim() && items.length === 1 && items[0].bottles.length > 1 ? items[0].item.id : null
  const activeCount = bottles.filter((bottle) => isActive(bottle.status)).length
  const inStock = `${activeCount} ${activeCount === 1 ? 'bottle' : 'bottles'} in stock`
  const matches = keep.size ? groupBar(bottles, filter, query).flatMap((category) => category.items) : items
  const matchedCount = matches.reduce((count, group) => count + group.bottles.length, 0)

  function navigate(nextQuery: string, nextFilter: BarFilter) {
    setQuery(nextQuery)
    setFilter(nextFilter)
    setKeep(new Set())
    setAutoClosed(null)
    window.history.replaceState(null, '', barHref(nextQuery, nextFilter))
  }

  // A single search match opens even if it was collapsed before; collapsing it lasts for this search.
  const isOpen = (itemId: string) => itemId === autoOpen ? autoClosed !== itemId : expanded.get(itemId) ?? false

  function toggle(itemId: string, open: boolean) {
    if (itemId === autoOpen) return setAutoClosed(open ? itemId : null)
    remembered.set(itemId, !open)
    setExpanded(new Map(remembered))
  }

  function busy(id: string, value: boolean) {
    if (value) inFlight.current.add(id)
    else inFlight.current.delete(id)
    setPending(new Set(inFlight.current))
  }

  function show(bottle: BarBottle) {
    setBottles((list) => list.map((b) => b.id === bottle.id ? bottle : b))
    setKeep((ids) => new Set(ids).add(bottle.id))
  }

  async function applyChange(change: BottleChange, mode: 'save' | 'reload') {
    const { bottle, next, undo } = change
    const { id } = bottle
    if (inFlight.current.has(id) || (mode === 'save' && unconfirmed.has(id))) return
    busy(id, true)
    try {
      // A lost response can mean the write succeeded. Reload never repeats the write.
      const result = mode === 'reload' ? null : await updateBottle(id, next, bottle.updated_at).catch((error: unknown) => {
        console.error('Could not confirm the bottle change', error)
        return { success: false as const, error: 'Could not confirm the change. Check the saved state and try again.' }
      })
      const saved = result?.success ? result : await getBottle(id).catch((error: unknown) => {
        console.error('Could not reload the bottle', error)
        return { success: false as const, error: 'Check your connection, then reload this bottle.' }
      })
      if (!saved.success) {
        setUnconfirmed((current) => new Map(current).set(id, change))
        setKeep((ids) => new Set(ids).add(id))
        setToast({ kind: 'error', text: `Could not confirm the change. ${saved.error}` })
        return
      }
      if (mode === 'reload') {
        setUnconfirmed((current) => {
          const remaining = new Map(current)
          remaining.delete(id)
          return remaining
        })
        setToast(null)
      }
      show(saved.data)
      if (saved.data.status === 'removed') setRemoving((current) => current?.id === id ? null : current)
      if (!result?.success && !sameState(saved.data, next)) {
        setToast({ kind: 'error', text: result?.error ?? `Saved state: ${STATUS_LABEL[saved.data.status]}. Check before trying again.` })
      } else if (!undo) {
        setToast({ kind: 'undo', text: `${bottle.item.name}: ${STATUS_LABEL[next.status]}`, bottle: saved.data, previous: stateOf(bottle) })
      }
    } finally {
      busy(id, false)
    }
  }

  function change(bottle: BarBottle, status: BottleStatus, removalNote?: string) {
    if (status !== 'removed') setRemoving(null)
    return applyChange({ bottle, next: statusChange(bottle, status, localDate(), removalNote) }, 'save')
  }

  function undo(current: Extract<Toast, { kind: 'undo' }>) {
    setToast(null)
    return applyChange({ bottle: current.bottle, next: current.previous, undo: true }, 'save')
  }

  function cancelRemove(bottleId: string) {
    setRemoving(null)
    document.getElementById(`state-${bottleId}`)?.focus()
  }

  function bottleRow(bottle: BarBottle, nested: boolean) {
    const quick = QUICK_ACTION[bottle.status]
    const facts = bottleFacts(bottle).join(', ')
    const name = nested ? `${bottle.item.name}, ${STATUS_LABEL[bottle.status]}${facts ? `, ${facts}` : ''}` : bottle.item.name
    const disabled = pending.has(bottle.id)
    const unresolved = unconfirmed.get(bottle.id)
    const indent = nested ? 'pl-6' : 'pl-4'
    const remove = removing?.id === bottle.id ? removing : null
    return (
      <li key={bottle.id}>
        <div className={`flex items-center gap-2 py-1.5 pr-3 ${indent}`}>
          <Link href={route.bottle(bottle.id, returnTo)} className="ui-focus min-w-0 flex-1 rounded-lg py-1 wrap-anywhere">
            {!nested && <span className="block font-medium leading-snug text-ink">{bottle.item.name}</span>}
            <span className="block text-sm text-ink-muted">
              <StatusBadge status={bottle.status} className="mr-1" /> <BottleFacts bottle={bottle} />
            </span>
          </Link>
          {!unresolved && quick && (
            <Button variant="secondary" className="shrink-0 px-2.5" disabled={disabled} aria-label={`${quick.label}: ${name}`}
              onClick={() => change(bottle, quick.status)}>
              {quick.label}
            </Button>
          )}
          {unresolved ? (
            <Button variant="secondary" disabled={disabled} aria-label={`Reload: ${name}`} onClick={() => applyChange(unresolved, 'reload')}>
              {disabled ? 'Reloading…' : 'Reload'}
            </Button>
          ) : (
            <StateMenu bottleId={bottle.id} status={bottle.status} label={`Change state: ${name}`} disabled={disabled}
              onSelect={(status) => status === 'removed' ? setRemoving({ id: bottle.id, reason: '' }) : change(bottle, status)} />
          )}
        </div>
        {remove && !unresolved && (
          <form
            id={`remove-form-${bottle.id}`}
            aria-label={`Remove ${name}`}
            data-unsaved-edit="true"
            className={`scroll-mt-14 scroll-mb-[calc(4.5rem+env(safe-area-inset-bottom))] space-y-2 pr-3 pb-3 ${indent}`}
            onSubmit={(event) => {
              event.preventDefault()
              change(bottle, 'removed', remove.reason)
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || disabled) return
              event.preventDefault()
              cancelRemove(bottle.id)
            }}
          >
            <Label htmlFor={`remove-${bottle.id}`}>Reason for removing <span className="font-normal">(optional)</span></Label>
            <Input id={`remove-${bottle.id}`} value={remove.reason} maxLength={1000} autoFocus
              placeholder="e.g. Broken, given away" onChange={(event) => setRemoving({ id: bottle.id, reason: event.target.value })} />
            <div className="flex gap-2">
              <Button type="submit" variant="danger" className="flex-1" disabled={disabled}>{disabled ? 'Removing…' : 'Remove'}</Button>
              <Button variant="secondary" disabled={disabled} onClick={() => cancelRemove(bottle.id)}>Cancel</Button>
            </div>
          </form>
        )}
      </li>
    )
  }

  return (
    <PageContainer size="list" className="space-y-3">
      {bottles.length === 0 ? (
        <EmptyState
          title="My Bar is empty"
          description="Add the bottles you have at home. New purchases can add their bottles too."
          action={<ButtonLink href={route.bottleNew({ returnTo })}>Add bottle</ButtonLink>}
        />
      ) : (
        <>
          <CatalogSearch label="Search My Bar by name or category" query={query} placeholder="Search name or category"
            onChange={(value) => navigate(value, filter)} />
          <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
            {BAR_FILTERS.map(({ value, label }) => (
              <Chip key={value} selected={filter === value} onClick={() => navigate(query, value)}>{label}</Chip>
            ))}
          </div>
          <p className="text-xs font-medium text-ink-muted" aria-live="polite">
            {items.length === 0
              ? (filter === 'out' && !query.trim() ? 'Nothing is out of stock.' : 'No bottles match your search or filter.')
              : filter === 'out' ? `${matches.length} ${matches.length === 1 ? 'item' : 'items'} out of stock`
                : query.trim() || filter !== 'active' ? `${matchedCount} of ${inStock}` : inStock}
          </p>
          {categories.map(({ category, items }) => (
            <section key={category} aria-label={category} className="space-y-1.5">
              <h2 className="px-1 text-sm font-semibold text-ink-muted">{category}</h2>
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {items.map(({ item, bottles }) => {
                  if (bottles.length === 1) return bottleRow(bottles[0], false)
                  const open = isOpen(item.id)
                  return (
                    <li key={item.id}>
                      <button type="button" aria-expanded={open} aria-controls={`bar-${item.id}`} onClick={() => toggle(item.id, open)}
                        className="ui-focus flex min-h-14 w-full items-center justify-between gap-2 rounded-xl px-4 py-2 text-left hover:bg-canvas">
                        <span className="min-w-0">
                          <span className="block font-medium leading-snug text-ink wrap-anywhere">{item.name}</span>
                          <span className="mt-0.5 flex flex-wrap gap-1.5">
                            {statusSummary(bottles).map(({ status, count }) => (
                              <Badge key={status} tone={status === 'low' ? 'warning' : 'neutral'}>{count} {STATUS_LABEL[status].toLowerCase()}</Badge>
                            ))}
                          </span>
                        </span>
                        <Chevron open={open} />
                      </button>
                      {open && (
                        <ul id={`bar-${item.id}`} className="divide-y divide-line border-t border-line">
                          {bottles.map((bottle) => bottleRow(bottle, true))}
                        </ul>
                      )}
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </>
      )}
      {toast && (
        <div className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 px-4">
          <div role={toast.kind === 'error' ? 'alert' : 'status'}
            className="mx-auto flex max-w-lg items-center gap-1 rounded-xl bg-ink py-1 pr-1 pl-4 text-sm text-white shadow-lg">
            <span className="min-w-0 flex-1 wrap-anywhere">{toast.text}</span>
            {toast.kind === 'undo' && (
              <button type="button" className="ui-focus min-h-11 rounded-lg px-3 font-semibold text-indigo-200" onClick={() => undo(toast)}>Undo</button>
            )}
            <button type="button" aria-label="Dismiss" className="ui-focus min-h-11 min-w-11 rounded-lg text-lg" onClick={() => setToast(null)}>×</button>
          </div>
        </div>
      )}
    </PageContainer>
  )
}
