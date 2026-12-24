import { courierFeeParts, ESTIMATED_DELIVERY_FEE, locationIn, pickupIn } from './fulfilment'
import { canonicalRetailerId, getStore, STORES } from './stores'

/** How a retailer's part of a plan is obtained: courier, click & collect, or a walk-in shelf purchase. */
export type OrderChannel = 'delivery' | 'pickup' | 'store'

export type OrderLine = { retailer_id: string; subtotal_eur: number; channel: OrderChannel }

/** `known`: from the retailer policy; `estimated`: a typical or slot-dependent price; `unknown`: charged but not priceable. */
export type CostStatus = 'known' | 'estimated' | 'unknown'

/** `maintained`: Scout's researched retailer policy; `unknown`: a retailer discovered by an aggregator (e.g. Pricelio's Aibė). */
export type RetailerPolicy = 'maintained' | 'unknown'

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
  policy: RetailerPolicy
  channel: OrderChannel
  merchandise_eur: number
  fees: FeeComponent[]
  cost_status: CostStatus
  minimum_order_eur: number | null
  /** True when no known minimum order is violated: also true when there is no minimum or it is unknown (minimum_order_eur null). */
  minimum_met: boolean
  shortfall_eur?: number
  free_delivery_from_eur?: number
  remaining_for_free_delivery_eur?: number
  /** Null when the retailer has no maintained policy. */
  pickup_in_city: boolean | null
  pickup_cities?: string[]
  /** Null when feasibility cannot be verified (no maintained policy for this channel). */
  feasible: boolean | null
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
  /** `unverified`: some retailer's channel has no maintained policy, so neither feasibility nor fees are known. */
  status: 'payable' | 'estimated' | 'unverified' | 'infeasible'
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
/** Retailer IDs as search_offers returns them: maintained retailers and aggregator chains slugged by storeIdFromName. */
export const RETAILER_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const RETAILER_ID_MAX_LENGTH = 40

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

/** A retailer channel's fulfilment terms for a subtotal: shared by calculate_order_cost and search_offers. */
export type ChannelTerms = {
  retailer: string
  policy: RetailerPolicy
  fees: FeeComponent[]
  cost_status: CostStatus
  /** Sum of the priced fees in cents; unknown components are listed in `fees`, never counted as zero. */
  priced_fees_cents: number
  minimum_cents: number | null
  free_from_cents: number | null
  pickup_in_city: boolean | null
  pickup_cities: string[]
  /** Null when the channel has no maintained policy, so feasibility cannot be verified. */
  feasible: boolean | null
  issues: string[]
  warnings: string[]
  policy_note?: string
  policy_source?: string
}

export function channelTerms(retailerId: string, channel: OrderChannel, subtotalCents: number, city: string): ChannelTerms {
  const store = STORES[retailerId]
  if (!store) return unknownPolicyTerms(retailerId, channel, city)
  const policy = store.shipping
  const pickupHere = pickupIn(store.id, city)
  const pickupCities = policy.pickup?.locations.map((location) => location.city) ?? []
  const fees: FeeComponent[] = []
  const issues: string[] = []
  const warnings: string[] = []
  let minimum: number | null = null
  let freeFrom: number | null = null

  if (channel === 'store') {
    // Walk-in: a shelf purchase in a physical shop. Pickup points double as shops unless shops are listed separately.
    const shops = store.shops ?? policy.pickup?.locations ?? []
    if (!store.channels.includes('offline')) issues.push(`${store.name} has no walk-in shop.`)
    else if (shops.length > 0 && !locationIn(shops, city)) warnings.push(`No listed ${store.name} shop in ${city}; listed: ${shops.map((shop) => shop.city).join(', ')}.`)
  } else if (channel === 'pickup') {
    // Click & collect is an online order collected in person, so it needs online ordering as well as a pickup point.
    if (!store.channels.includes('online') || !policy.pickup) issues.push(`${store.name} offers no click & collect.`)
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
    const parts = courierFeeParts(store.id, eur(subtotalCents))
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
    // Extras such as Maxima packaging still apply above the free-delivery threshold.
    for (const extra of policy.unpricedExtras ?? []) fees.push({ kind: 'extra', amount_eur: null, status: 'unknown', note: `${extra} charged at checkout` })
  }

  return {
    retailer: store.name,
    policy: 'maintained',
    fees,
    cost_status: statusOf(fees),
    priced_fees_cents: pricedCents(fees),
    minimum_cents: minimum == null ? null : toCents(minimum),
    free_from_cents: freeFrom,
    pickup_in_city: pickupHere != null,
    pickup_cities: pickupHere ? [] : pickupCities,
    feasible: issues.length === 0,
    issues,
    warnings,
    ...(policy.notes ? { policy_note: policy.notes } : {}),
    ...(policy.source ? { policy_source: policy.source } : {}),
  }
}

/** A retailer Scout has no maintained policy for: walk-in shelf prices are costed as-is, online channels stay unverified. */
function unknownPolicyTerms(retailerId: string, channel: OrderChannel, city: string): ChannelTerms {
  const name = getStore(retailerId).name
  const fees: FeeComponent[] = channel === 'store' ? [] : [{
    kind: channel, amount_eur: null, status: 'unknown', note: `No maintained ${channel} policy for ${name}.`,
  }]
  return {
    retailer: name,
    policy: 'unknown',
    fees,
    cost_status: statusOf(fees),
    priced_fees_cents: 0,
    minimum_cents: null,
    free_from_cents: null,
    pickup_in_city: null,
    pickup_cities: [],
    feasible: channel === 'store' ? true : null,
    issues: [],
    warnings: [channel === 'store'
      ? `No maintained policy for ${name}: shop locations in ${city} and shelf prices are unverified.`
      : `No maintained policy for ${name}: whether it offers ${channel === 'pickup' ? 'click & collect' : 'delivery'}, its fees and any minimum order are unverified.`],
  }
}

const pricedCents = (fees: FeeComponent[]) => fees.reduce((sum, fee) => sum + (fee.amount_eur == null ? 0 : toCents(fee.amount_eur)), 0)

/** How far a subtotal falls short of the channel's minimum order, in cents (0 when met or there is none). */
export function minimumShortfallCents(terms: Pick<ChannelTerms, 'minimum_cents'>, subtotalCents: number): number {
  return terms.minimum_cents != null && subtotalCents < terms.minimum_cents ? terms.minimum_cents - subtotalCents : 0
}

function retailerCost(line: OrderLine, city: string): RetailerCost {
  const subtotal = toCents(line.subtotal_eur)
  const terms = channelTerms(line.retailer_id, line.channel, subtotal, city)
  const issues = [...(subtotal === 0 ? ['Empty order.'] : []), ...terms.issues]
  const minimum = terms.minimum_cents
  const shortfall = minimumShortfallCents(terms, subtotal)
  const minimumMet = shortfall === 0
  if (!minimumMet) issues.push(`Below the ${money(minimum!)} minimum order by ${money(shortfall)}.`)

  const feasible = issues.length > 0 ? false : terms.feasible
  const status = terms.cost_status
  const freeFrom = terms.free_from_cents
  const remaining = freeFrom != null && subtotal < freeFrom ? freeFrom - subtotal : null
  const sum = eur(subtotal + terms.priced_fees_cents)

  return {
    retailer_id: line.retailer_id,
    retailer: terms.retailer,
    policy: terms.policy,
    channel: line.channel,
    merchandise_eur: eur(subtotal),
    fees: terms.fees,
    cost_status: status,
    minimum_order_eur: minimum == null ? null : eur(minimum),
    minimum_met: minimumMet,
    ...(minimumMet ? {} : { shortfall_eur: eur(shortfall) }),
    ...(freeFrom != null ? { free_delivery_from_eur: eur(freeFrom) } : {}),
    ...(remaining != null ? { remaining_for_free_delivery_eur: eur(remaining) } : {}),
    pickup_in_city: terms.pickup_in_city,
    ...(terms.pickup_cities.length > 0 ? { pickup_cities: terms.pickup_cities } : {}),
    feasible,
    issues,
    warnings: terms.warnings,
    total_eur: feasible === true && status === 'known' ? sum : null,
    ...(feasible === true && status !== 'known' ? { estimated_total_eur: sum } : {}),
    ...(terms.policy_note ? { policy_note: terms.policy_note } : {}),
    ...(terms.policy_source ? { policy_source: terms.policy_source } : {}),
  }
}
/**
 * Deterministic cost of a proposed purchasing plan using Scout's retailer policies. Amounts are summed in
 * whole cents. Unknown fees are never treated as zero, and an infeasible plan never gets a payable total.
 */
export function calculateOrderCost(lines: OrderLine[], city: string): OrderCost {
  if (lines.length === 0 || lines.length > MAX_ORDER_LINES) throw new OrderCostError(`Provide 1–${MAX_ORDER_LINES} retailer orders`)
  const seen = new Set<string>()
  const resolved = lines.map((line) => {
    if (!RETAILER_ID_PATTERN.test(line.retailer_id) || line.retailer_id.length > RETAILER_ID_MAX_LENGTH) {
      throw new OrderCostError(`Invalid retailer ID: ${String(line.retailer_id).slice(0, RETAILER_ID_MAX_LENGTH)}`)
    }
    const retailerId = canonicalRetailerId(line.retailer_id)
    const key = `${retailerId}:${line.channel}`
    if (seen.has(key)) throw new OrderCostError(`Duplicate ${line.channel} order for ${retailerId}; combine its subtotals`)
    seen.add(key)
    return { line: { ...line, retailer_id: retailerId }, alias: retailerId === line.retailer_id ? null : line.retailer_id }
  })
  const retailers = resolved.map(({ line, alias }) => {
    const cost = retailerCost(line, city)
    return alias ? { ...cost, warnings: [`retailer_id "${alias}" was resolved to "${line.retailer_id}".`, ...cost.warnings] } : cost
  })
  const cents = (field: 'merchandise_eur' | 'total_eur' | 'estimated_total_eur') =>
    retailers.reduce((sum, retailer) => sum + toCents(retailer[field] ?? retailer.total_eur ?? 0), 0)
  const merchandise = cents('merchandise_eur')
  const status: OrderCost['status'] = retailers.some((retailer) => retailer.feasible === false)
    ? 'infeasible'
    : retailers.some((retailer) => retailer.feasible == null) ? 'unverified'
      : retailers.every((retailer) => retailer.total_eur != null) ? 'payable' : 'estimated'
  const notes = [
    'Fees come from Boozer Scout\'s maintained retailer policies; confirm them at checkout.',
    'Walk-in (store) purchases carry no fee. Travel, fuel and convenience are not costed.',
  ]
  if (status === 'infeasible') notes.push('At least one retailer order is infeasible as specified, so no total is payable.')
  if (status === 'unverified') notes.push('At least one retailer has no maintained policy for its channel, so feasibility and fees are unverified and no total is given. Check that retailer directly or choose another channel.')
  if (status === 'estimated') notes.push('Some fees are estimated or unknown: total_eur is withheld; estimated_total_eur is not a verified cost and excludes unknown components.')
  if (retailers.some((retailer) => retailer.policy === 'unknown' && retailer.channel === 'store')) {
    notes.push('Retailers marked policy "unknown" are costed at their listed walk-in price only; their shop locations are unverified.')
  }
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
