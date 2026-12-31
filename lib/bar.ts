import { formatDate, type Item } from '@/lib/types'

export const BOTTLE_STATUSES = ['sealed', 'open', 'low', 'finished', 'removed'] as const
export type BottleStatus = (typeof BOTTLE_STATUSES)[number]
export type ActiveStatus = Extract<BottleStatus, 'sealed' | 'open' | 'low'>
export const BOTTLE_SOURCES = ['initial', 'gift', 'purchase'] as const
export type BottleSource = (typeof BOTTLE_SOURCES)[number]

export type BottlePurchase = {
  id: string
  purchased_at: string
  quantity: number
  unit_volume_ml: number | null
  store: { name: string } | null
}

export type BarBottle = {
  id: string
  user_id: string
  item_id: string
  purchase_id: string | null
  volume_ml: number | null
  status: BottleStatus
  source: BottleSource
  opened_at: string | null
  finished_at: string | null
  notes: string | null
  removal_note: string | null
  created_at: string
  updated_at: string
  item: Pick<Item, 'id' | 'name' | 'category'>
  purchase: BottlePurchase | null
}

export const BAR_BOTTLE_SELECT =
  '*, item:items(id, name, category), purchase:purchases(id, purchased_at, quantity, unit_volume_ml, store:stores(name))'

/** A purchase of the bottle's Item that a bottle can be linked to; `linked` bottles already use it. */
export type PurchaseOption = BottlePurchase & { linked: number }

export function purchaseLabel(purchase: BottlePurchase) {
  const volume = purchase.unit_volume_ml ? ` × ${purchase.unit_volume_ml} mL` : ''
  return `${formatDate(purchase.purchased_at)} · ${purchase.store?.name ?? 'Unknown store'} · ${purchase.quantity}${volume}`
}

export const STATUS_LABEL: Record<BottleStatus, string> = {
  sealed: 'Sealed',
  open: 'Open',
  low: 'Low',
  finished: 'Finished',
  removed: 'Removed',
}

export const SOURCE_LABEL: Record<BottleSource, string> = {
  initial: 'Initial stock',
  gift: 'Gift',
  purchase: 'Purchase',
}

export const QUICK_ACTION: Partial<Record<BottleStatus, { status: BottleStatus; label: string }>> = {
  sealed: { status: 'open', label: 'Open' },
  open: { status: 'low', label: 'Mark low' },
  low: { status: 'finished', label: 'Finish' },
}

export function isActive(status: BottleStatus): status is ActiveStatus {
  return status === 'sealed' || status === 'open' || status === 'low'
}

export type BottleState = Pick<BarBottle, 'status' | 'opened_at' | 'finished_at' | 'removal_note'>

/**
 * Dates follow the action, matching the ChatGPT management rules: opening a sealed bottle
 * records today, Finish records today, and an unknown opening date is never invented, so
 * correcting a Low, Finished or Removed bottle back to Open keeps it unknown.
 */
export function statusChange(bottle: BottleState, status: BottleStatus, today: string, removalNote?: string | null): BottleState {
  switch (status) {
    case 'sealed':
      return { status, opened_at: null, finished_at: null, removal_note: null }
    case 'open':
      return { status, opened_at: bottle.status === 'sealed' ? today : bottle.opened_at, finished_at: null, removal_note: null }
    case 'low':
      return { status, opened_at: bottle.opened_at, finished_at: null, removal_note: null }
    case 'finished':
      return {
        status,
        opened_at: bottle.opened_at,
        finished_at: bottle.opened_at && bottle.opened_at > today ? bottle.opened_at : today,
        removal_note: null,
      }
    case 'removed':
      return { status, opened_at: bottle.opened_at, finished_at: null, removal_note: removalNote?.trim() || null }
  }
}

export function localDate(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export function formatVolume(ml: number | null) {
  return ml == null ? null : `${ml} mL`
}

/** Short secondary facts for a bottle row: volume, known dates, gift source, removal reason. */
export function bottleFacts(bottle: Pick<BarBottle, 'volume_ml' | 'opened_at' | 'finished_at' | 'source' | 'removal_note'>) {
  return [
    formatVolume(bottle.volume_ml),
    bottle.opened_at && `Opened ${formatDate(bottle.opened_at)}`,
    bottle.finished_at && `Finished ${formatDate(bottle.finished_at)}`,
    bottle.source === 'gift' && 'Gift',
    bottle.removal_note,
  ].filter((fact): fact is string => !!fact)
}

export type BarFilter = 'active' | 'open' | 'sealed' | 'low' | 'out'
export const BAR_FILTERS: { value: BarFilter; label: string }[] = [
  { value: 'active', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'sealed', label: 'Sealed' },
  { value: 'low', label: 'Low' },
  { value: 'out', label: 'Out of stock' },
]

export function parseBarFilter(value: string | null | undefined): BarFilter {
  return BAR_FILTERS.some((filter) => filter.value === value) ? value as BarFilter : 'active'
}

export type BarItemGroup = { item: BarBottle['item']; bottles: BarBottle[] }
export type BarCategory = { category: string; items: BarItemGroup[] }

function searchKey(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })
const STATUS_ORDER: Record<BottleStatus, number> = { open: 0, low: 1, sealed: 2, finished: 3, removed: 4 }

export function compareBottles(a: BarBottle, b: BarBottle) {
  return STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
    || (b.volume_ml ?? 0) - (a.volume_ml ?? 0)
    || a.created_at.localeCompare(b.created_at)
    || a.id.localeCompare(b.id)
}

/**
 * Groups bottles by category and Item, both A–Z. Search matches every word against the Item
 * name and category. Out of stock lists previously tracked Items without an active bottle.
 * Bottles in `keep` stay visible after a change, so the list does not jump under the finger.
 */
export function groupBar(bottles: BarBottle[], filter: BarFilter, query = '', keep: ReadonlySet<string> = new Set()): BarCategory[] {
  const words = searchKey(query).split(/\s+/).filter(Boolean)
  const byItem = new Map<string, BarBottle[]>()
  for (const bottle of bottles) {
    const list = byItem.get(bottle.item_id)
    if (list) list.push(bottle)
    else byItem.set(bottle.item_id, [bottle])
  }

  const categories = new Map<string, BarItemGroup[]>()
  for (const all of byItem.values()) {
    const item = all[0].item
    const key = searchKey(`${item.name} ${item.category}`)
    if (!words.every((word) => key.includes(word))) continue
    const out = !all.some((bottle) => isActive(bottle.status))
    const shown = all.filter((bottle) => keep.has(bottle.id) || (
      filter === 'out' ? out : filter === 'active' ? isActive(bottle.status) : bottle.status === filter
    ))
    if (!shown.length) continue
    const group = { item, bottles: shown.sort(compareBottles) }
    const list = categories.get(item.category)
    if (list) list.push(group)
    else categories.set(item.category, [group])
  }

  return [...categories]
    .map(([category, items]) => ({ category, items: items.sort((a, b) => byName(a.item.name, b.item.name)) }))
    .sort((a, b) => byName(a.category, b.category))
}

/** Concise counts for a collapsed Item, e.g. "1 open · 2 sealed". */
export function statusSummary(bottles: Pick<BarBottle, 'status'>[]) {
  return BOTTLE_STATUSES
    .map((status) => ({ status, count: bottles.filter((bottle) => bottle.status === status).length }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status])
}
