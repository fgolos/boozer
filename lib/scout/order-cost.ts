import { courierFeeParts, ESTIMATED_DELIVERY_FEE, pickupIn } from './fulfilment'
import { STORES } from './stores'

/** How a retailer's part of a plan is obtained: courier, click & collect, or a walk-in shelf purchase. */
export type OrderChannel = 'delivery' | 'pickup' | 'store'

export type OrderLine = { retailer_id: string; subtotal_eur: number; channel: OrderChannel }

/** `known`: from the retailer policy; `estimated`: a typical or slot-dependent price; `unknown`: charged but not priceable. */
export type CostStatus = 'known' | 'estimated' | 'unknown'

export type FeeComponent = {
  kind: 'delivery' | 'small_order' | 'pickup' | 'extra'
  /** Null only for an unknown component. */
  amount_eur: number | null
  status: CostStatus
  note?: string
}

export type RetailerCost = {
  retailer_id: string
  retailer: string
  channel: OrderChannel
  merchandise_eur: number
  fees: FeeComponent[]
  cost_status: CostStatus
  minimum_order_eur: number | null
  minimum_met: boolean
  shortfall_eur?: number
  free_delivery_from_eur?: number
  remaining_for_free_delivery_eur?: number
  pickup_in_city: boolean
  pickup_cities?: string[]
  feasible: boolean
  /** Reasons the order cannot be placed as specified. */
  issues: string[]
  /** Non-blocking points to check. */
  warnings: string[]
  /** Payable total: only when feasible and every fee is known. */
  total_eur: number | null
  /** Feasible but with estimated fees; excludes unknown components, which are listed in `fees`. */
  estimated_total_eur?: number
  policy_note?: string
  policy_source?: string
}

export type OrderCost = {
  city: string
  status: 'payable' | 'estimated' | 'infeasible'
  merchandise_eur: number
  /** Set only when payable. */
  fees_eur: number | null
  total_eur: number | null
  estimated_total_eur?: number
  retailers: RetailerCost[]
  notes: string[]
}

export const MAX_ORDER_LINES = 15
export const MAX_SUBTOTAL_EUR = 100_000
export const ORDER_RETAILER_IDS = Object.keys(STORES) as [string, ...string[]]

export class OrderCostError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'OrderCostError'
  }
}

const eur = (cents: number) => cents / 100
const money = (cents: number) => `€${eur(cents).toFixed(2)}`

/** Whole cents for a non-negative amount with at most two decimals; rejects anything else rather than rounding it. */
export function toCents(value: number): number {
  const cents = Math.round(value * 100)
  if (!Number.isFinite(value) || value < 0 || value > MAX_SUBTOTAL_EUR || Math.abs(value * 100 - cents) > 1e-6) {
    throw new OrderCostError(`Invalid EUR amount: ${value}`)
  }
  return cents
}

const statusOf = (fees: FeeComponent[]): CostStatus =>
  fees.some((fee) => fee.status === 'unknown') ? 'unknown' : fees.some((fee) => fee.status === 'estimated') ? 'estimated' : 'known'

function retailerCost(line: OrderLine, city: string): RetailerCost {
  const store = STORES[line.retailer_id]
  if (!store) throw new OrderCostError(`Unknown retailer: ${String(line.retailer_id).slice(0, 40)}`)
  const policy = store.shipping
  const subtotal = toCents(line.subtotal_eur)
  const pickupHere = pickupIn(store.id, city)
  const pickupCities = policy.pickup?.locations.map((location) => location.city) ?? []
  const fees: FeeComponent[] = []
  const issues: string[] = []
  const warnings: string[] = []
  let minimum: number | null = null
  let freeFrom: number | null = null

  if (subtotal === 0) issues.push('Empty order.')
  if (line.channel === 'store') {
    if (!store.channels.includes('offline')) issues.push(`${store.name} has no walk-in shop.`)
    else if (pickupCities.length > 0 && !pickupHere) warnings.push(`No listed ${store.name} shop in ${city}; listed: ${pickupCities.join(', ')}.`)
  } else if (line.channel === 'pickup') {
    if (!policy.pickup) issues.push(`${store.name} offers no click & collect.`)
    else if (!pickupHere) issues.push(`${store.name} has no pickup point in ${city}.`)
    else {
      fees.push({ kind: 'pickup', amount_eur: policy.pickup.fee, status: 'known' })
      minimum = policy.pickup.minOrder
    }
  } else if (!store.channels.includes('online') || (policy.deliveryFee == null && policy.freeOver == null)) {
    issues.push(`${store.name} does not deliver.`)
  } else {
    minimum = policy.minOrder
    if (policy.freeOver != null) freeFrom = toCents(policy.freeOver)
    const parts = courierFeeParts(store.id, eur(subtotal))
    if (parts.free) {
      fees.push({ kind: 'delivery', amount_eur: 0, status: 'known', note: `Free from ${money(freeFrom!)}.` })
    } else if (parts.deliveryCents == null) {
      fees.push({ kind: 'delivery', amount_eur: ESTIMATED_DELIVERY_FEE, status: 'estimated',
        note: 'Fee shown only at checkout; typical courier fee used.' })
    } else {
      fees.push({ kind: 'delivery', amount_eur: eur(parts.deliveryCents), status: policy.deliveryFeeVaries ? 'estimated' : 'known',
        ...(policy.deliveryFeeVaries ? { note: 'Usual slot price; varies by delivery slot.' } : {}) })
    }
    if (parts.smallOrderCents > 0) {
      fees.push({ kind: 'small_order', amount_eur: eur(parts.smallOrderCents), status: 'known',
        note: `Under ${money(toCents(policy.smallBasket!.under))}.` })
    }
    for (const extra of policy.unpricedExtras ?? []) fees.push({ kind: 'extra', amount_eur: null, status: 'unknown', note: `${extra} charged at checkout` })
  }

  const minimumCents = minimum == null ? null : toCents(minimum)
  const minimumMet = minimumCents == null || subtotal >= minimumCents
  if (!minimumMet) issues.push(`Below the ${money(minimumCents!)} minimum order by ${money(minimumCents! - subtotal)}.`)

  const feasible = issues.length === 0
  const status = statusOf(fees)
  const pricedFees = fees.reduce((sum, fee) => sum + (fee.amount_eur == null ? 0 : toCents(fee.amount_eur)), 0)
  const remaining = freeFrom != null && subtotal < freeFrom ? freeFrom - subtotal : null

  return {
    retailer_id: store.id,
    retailer: store.name,
    channel: line.channel,
    merchandise_eur: eur(subtotal),
    fees,
    cost_status: status,
    minimum_order_eur: minimumCents == null ? null : eur(minimumCents),
    minimum_met: minimumMet,
    ...(minimumMet ? {} : { shortfall_eur: eur(minimumCents! - subtotal) }),
    ...(freeFrom != null ? { free_delivery_from_eur: eur(freeFrom) } : {}),
    ...(remaining != null ? { remaining_for_free_delivery_eur: eur(remaining) } : {}),
    pickup_in_city: pickupHere != null,
    ...(!pickupHere && pickupCities.length > 0 ? { pickup_cities: pickupCities } : {}),
    feasible,
    issues,
    warnings,
    total_eur: feasible && status === 'known' ? eur(subtotal + pricedFees) : null,
    ...(feasible && status !== 'known' ? { estimated_total_eur: eur(subtotal + pricedFees) } : {}),
    ...(policy.notes ? { policy_note: policy.notes } : {}),
    ...(policy.source ? { policy_source: policy.source } : {}),
  }
}

/**
 * Deterministic cost of a proposed purchasing plan using Scout's retailer policies. Amounts are summed in
 * whole cents. Unknown fees are never treated as zero, and an infeasible plan never gets a payable total.
 */
export function calculateOrderCost(lines: OrderLine[], city: string): OrderCost {
  if (lines.length === 0 || lines.length > MAX_ORDER_LINES) throw new OrderCostError(`Provide 1–${MAX_ORDER_LINES} retailer orders`)
  const seen = new Set<string>()
  for (const line of lines) {
    const key = `${line.retailer_id}:${line.channel}`
    if (seen.has(key)) throw new OrderCostError(`Duplicate ${line.channel} order for ${line.retailer_id}; combine its subtotals`)
    seen.add(key)
  }
  const retailers = lines.map((line) => retailerCost(line, city))
  const cents = (field: 'merchandise_eur' | 'total_eur' | 'estimated_total_eur') =>
    retailers.reduce((sum, retailer) => sum + toCents(retailer[field] ?? retailer.total_eur ?? 0), 0)
  const merchandise = cents('merchandise_eur')
  const status: OrderCost['status'] = retailers.some((retailer) => !retailer.feasible)
    ? 'infeasible'
    : retailers.every((retailer) => retailer.total_eur != null) ? 'payable' : 'estimated'
  const notes = [
    'Fees come from Boozer Scout\'s maintained retailer policies; confirm them at checkout.',
    'Walk-in (store) purchases carry no fee. Travel, fuel and convenience are not costed.',
  ]
  if (status === 'infeasible') notes.push('At least one retailer order is infeasible as specified, so no total is payable.')
  if (status === 'estimated') notes.push('Some fees are estimated or unknown: total_eur is withheld; estimated_total_eur is not a verified cost and excludes unknown components.')
  const total = status === 'payable' ? cents('total_eur') : null
  return {
    city,
    status,
    merchandise_eur: eur(merchandise),
    fees_eur: total == null ? null : eur(total - merchandise),
    total_eur: total == null ? null : eur(total),
    ...(status === 'estimated' ? { estimated_total_eur: eur(cents('estimated_total_eur')) } : {}),
    retailers,
    notes,
  }
}
