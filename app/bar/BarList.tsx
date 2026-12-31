'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { CatalogSearch } from '@/components/Catalog'
import { Badge } from '@/components/ui/Badge'
import { Button, ButtonLink } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Input, Label } from '@/components/ui/Field'
import { EmptyState } from '@/components/ui/States'
import { PageContainer } from '@/components/ui/Surfaces'
import { updateBottle } from '@/lib/actions/bar'
import {
  BAR_FILTERS, BOTTLE_STATUSES, QUICK_ACTION, STATUS_LABEL, bottleFacts, groupBar, isActive, localDate,
  parseBarFilter, statusChange, statusSummary, type BarBottle, type BarFilter, type BottleState, type BottleStatus,
} from '@/lib/bar'
import { ROUTES, route } from '@/lib/routes'

/** Expanded or collapsed Items, kept for the session like list scroll positions. */
const remembered = new Map<string, boolean>()

type Toast =
  | { kind: 'undo'; text: string; bottle: BarBottle; previous: BottleState }
  | { kind: 'error'; text: string }

function barHref(query: string, filter: BarFilter) {
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (filter !== 'active') params.set('filter', filter)
  return params.size ? `${ROUTES.bar}?${params}` : ROUTES.bar
}

const stateOf = ({ status, opened_at, finished_at, removal_note }: BarBottle): BottleState =>
  ({ status, opened_at, finished_at, removal_note })

export function StatusBadge({ status }: { status: BottleStatus }) {
  return <Badge tone={status === 'low' ? 'warning' : 'neutral'}>{STATUS_LABEL[status]}</Badge>
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      className={`shrink-0 text-ink-muted ${open ? 'rotate-180' : ''}`}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

export default function BarList({ bottles: loaded }: { bottles: BarBottle[] }) {
  const router = useRouter()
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
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set())
  const inFlight = useRef(new Set<string>())
  const [removing, setRemoving] = useState<{ id: string; reason: string } | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 10_000)
    return () => clearTimeout(timer)
  }, [toast])

  const returnTo = barHref(query, filter)
  const categories = groupBar(bottles, filter, query, keep)
  const items = categories.flatMap((category) => category.items)
  const autoOpen = query.trim() && items.length === 1 && items[0].bottles.length > 1 ? items[0].item.id : null
  const activeCount = bottles.filter((bottle) => isActive(bottle.status)).length

  function navigate(nextQuery: string, nextFilter: BarFilter) {
    setQuery(nextQuery)
    setFilter(nextFilter)
    setKeep(new Set())
    window.history.replaceState(null, '', barHref(nextQuery, nextFilter))
  }

  function toggle(itemId: string, open: boolean) {
    remembered.set(itemId, !open)
    setExpanded(new Map(remembered))
  }

  function busy(id: string, value: boolean) {
    if (value) inFlight.current.add(id)
    else inFlight.current.delete(id)
    setPending(new Set(inFlight.current))
  }

  async function save(bottle: BarBottle, next: BottleState, expectedUpdatedAt: string) {
    if (inFlight.current.has(bottle.id)) return null
    busy(bottle.id, true)
    const result = await updateBottle(bottle.id, next, expectedUpdatedAt)
    busy(bottle.id, false)
    if (!result.success) {
      setToast({ kind: 'error', text: result.error })
      router.refresh()
      return null
    }
    setBottles((list) => list.map((b) => b.id === bottle.id ? result.data : b))
    setKeep((ids) => new Set(ids).add(bottle.id))
    return result.data
  }

  async function change(bottle: BarBottle, status: BottleStatus, removalNote?: string) {
    setRemoving(null)
    const saved = await save(bottle, statusChange(bottle, status, localDate(), removalNote), bottle.updated_at)
    if (saved) setToast({ kind: 'undo', text: `${bottle.item.name}: ${STATUS_LABEL[status]}`, bottle: saved, previous: stateOf(bottle) })
  }

  async function undo(current: Extract<Toast, { kind: 'undo' }>) {
    setToast(null)
    await save(current.bottle, current.previous, current.bottle.updated_at)
  }

  function bottleRow(bottle: BarBottle, nested: boolean) {
    const quick = QUICK_ACTION[bottle.status]
    const facts = bottleFacts(bottle)
    const name = nested ? `${bottle.item.name}, ${STATUS_LABEL[bottle.status]}${facts ? `, ${facts}` : ''}` : bottle.item.name
    const disabled = pending.has(bottle.id)
    const indent = nested ? 'pl-6' : 'pl-4'
    return (
      <li key={bottle.id}>
        <div className={`flex items-center gap-2 py-1.5 pr-3 ${indent}`}>
          <Link href={route.bottle(bottle.id, returnTo)} className="ui-focus min-w-0 flex-1 rounded-lg py-1">
            {!nested && <span className="block font-medium leading-snug text-ink wrap-anywhere">{bottle.item.name}</span>}
            <span className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
              <StatusBadge status={bottle.status} />
              {facts && <span>{facts}</span>}
            </span>
          </Link>
          {quick && (
            <Button variant="secondary" className="shrink-0 px-2.5" disabled={disabled} aria-label={`${quick.label}: ${name}`}
              onClick={() => change(bottle, quick.status)}>
              {quick.label}
            </Button>
          )}
          <div className="relative shrink-0">
            <select
              aria-label={`Change state: ${name}`}
              value=""
              disabled={disabled}
              onChange={(event) => {
                const status = event.target.value as BottleStatus
                if (status === 'removed') setRemoving({ id: bottle.id, reason: '' })
                else if (status) change(bottle, status)
              }}
              className="ui-focus size-11 cursor-pointer appearance-none rounded-xl border border-line-strong bg-surface text-transparent disabled:opacity-50 [&>option]:text-ink"
            >
              <option value="" disabled hidden>Change state</option>
              {BOTTLE_STATUSES.filter((status) => status !== bottle.status).map((status) => (
                <option key={status} value={status}>{status === 'removed' ? 'Remove…' : STATUS_LABEL[status]}</option>
              ))}
            </select>
            <svg aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto text-ink-muted" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" />
            </svg>
          </div>
        </div>
        {removing?.id === bottle.id && (
          <form
            data-unsaved-edit="true"
            className={`space-y-2 pr-3 pb-3 ${indent}`}
            onSubmit={(event) => {
              event.preventDefault()
              change(bottle, 'removed', removing.reason)
            }}
          >
            <Label htmlFor={`remove-${bottle.id}`}>Reason for removing (optional)</Label>
            <Input id={`remove-${bottle.id}`} value={removing.reason} maxLength={1000} autoFocus
              placeholder="Broken, given away, sold…" onChange={(event) => setRemoving({ id: bottle.id, reason: event.target.value })} />
            <div className="flex gap-2">
              <Button type="submit" variant="danger" disabled={disabled}>Remove</Button>
              <Button variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button>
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
              : `${activeCount} ${activeCount === 1 ? 'bottle' : 'bottles'} in stock`}
          </p>
          {categories.map(({ category, items }) => (
            <section key={category} aria-label={category} className="space-y-1.5">
              <h2 className="px-1 text-sm font-semibold text-ink-muted">{category}</h2>
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {items.map(({ item, bottles }) => {
                  if (bottles.length === 1) return bottleRow(bottles[0], false)
                  const open = expanded.get(item.id) ?? item.id === autoOpen
                  return (
                    <li key={item.id}>
                      <button type="button" aria-expanded={open} aria-controls={`bar-${item.id}`} onClick={() => toggle(item.id, open)}
                        className="ui-focus flex min-h-14 w-full items-center justify-between gap-2 rounded-xl px-4 py-2 text-left hover:bg-canvas">
                        <span className="min-w-0">
                          <span className="block font-medium leading-snug text-ink wrap-anywhere">{item.name}</span>
                          <span className="flex flex-wrap gap-1.5">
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
