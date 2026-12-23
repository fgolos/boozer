import { getStore } from './stores'
import type { Channel, Offer, PickupLocation } from './types'

/** Typical Lithuanian courier price, used when a retailer's delivery fee is unknown so it can't win by looking free. */
export const ESTIMATED_DELIVERY_FEE = 4.99

/** How goods are obtained: courier delivery, click & collect, or a walk-in shelf purchase. */
export type Fulfilment = 'delivery' | 'pickup' | 'store'

const cents = (n: number) => Math.round(n * 100)

export type CourierFeeParts = {
  /** True when `amount` reaches the free-delivery threshold. */
  free: boolean
  /** Base courier fee in cents; null when the retailer's fee is unknown. */
  deliveryCents: number | null
  /** Small-order surcharge in cents (0 when none applies). */
  smallOrderCents: number
}

/** Courier fee components for `amount` worth of goods, compared in whole cents (`amount` ≥ threshold is free). */
export function courierFeeParts(storeId: string, amount: number): CourierFeeParts {
  const { deliveryFee, freeOver, smallBasket } = getStore(storeId).shipping
  if (freeOver != null && cents(amount) >= cents(freeOver)) return { free: true, deliveryCents: 0, smallOrderCents: 0 }
  const smallOrderCents = smallBasket && cents(amount) < cents(smallBasket.under) ? cents(smallBasket.fee) : 0
  return { free: false, deliveryCents: deliveryFee == null ? null : cents(deliveryFee), smallOrderCents }
}

/** Known courier fee for `amount` worth of goods (free-delivery threshold, small-order surcharge); null when unknown. */
function courierFee(storeId: string, amount: number): number | null {
  const { deliveryCents, smallOrderCents } = courierFeeParts(storeId, amount)
  return deliveryCents == null ? null : (deliveryCents + smallOrderCents) / 100
}

/** Courier fee for buying this single offer; shelf (offline) prices never carry one. Ignores minimum orders. */
export function shippingFor(offer: Offer): number | null {
  if (offer.channel === 'offline') return 0
  return courierFee(offer.storeId, offer.price)
}

const cityKey = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()

/** The location in `city` (accent- and case-insensitive), if any. */
export function locationIn(locations: PickupLocation[], city: string | null): PickupLocation | null {
  return city ? locations.find((l) => cityKey(l.city) === cityKey(city)) ?? null : null
}

/** The store's pickup point in `city` (accent- and case-insensitive), if it has one. */
export function pickupIn(storeId: string, city: string | null): PickupLocation | null {
  const pickup = getStore(storeId).shipping.pickup
  return pickup ? locationIn(pickup.locations, city) : null
}

export type OrderFulfilment = { fee: number; mode: Fulfilment }

/**
 * Cheapest way to fulfil an order of `subtotal` from one store: courier or, when available in `city`
 * and costing no more, pickup. Each online route counts only if `subtotal` meets its minimum order;
 * unknown courier fees use the estimate. Offline (walk-in shelf) orders are always free. Returns null
 * when no online route accepts the order.
 */
export function orderFulfilment(storeId: string, subtotal: number, city: string | null, channel: Channel): OrderFulfilment | null {
  if (channel === 'offline') return { fee: 0, mode: 'store' }

  const policy = getStore(storeId).shipping
  const delivery = policy.minOrder == null || subtotal >= policy.minOrder
    ? courierFee(storeId, subtotal) ?? ESTIMATED_DELIVERY_FEE
    : null
  const pickupFee = pickupIn(storeId, city) && policy.pickup && (policy.pickup.minOrder == null || subtotal >= policy.pickup.minOrder)
    ? policy.pickup.fee
    : null

  if (pickupFee != null && (delivery == null || pickupFee <= delivery)) return { fee: pickupFee, mode: 'pickup' }
  if (delivery != null) return { fee: delivery, mode: 'delivery' }
  return null
}
