import { orderFulfilment, shippingFor } from '@/lib/scout/fulfilment'
import type { Offer } from '@/lib/scout/types'

const offer = (o: Partial<Offer>): Offer => ({
  storeId: 'drinkas',
  storeName: 'Drinkas',
  sourceId: 'drinkas',
  title: 'Campari 1L',
  url: null,
  imageUrl: null,
  price: 20,
  regularPrice: null,
  volumeL: 1,
  packCount: 1,
  abv: 25,
  inStock: true,
  stockEvidence: 'reported',
  channel: 'online',
  updatedAt: null,
  shelfPriceEstimateEligible: false,
  ...o,
})

describe('shippingFor', () => {
  it('is free for offline offers', () => {
    expect(shippingFor(offer({ channel: 'offline' }))).toBe(0)
  })
  it('applies fee below the free threshold and none above', () => {
    expect(shippingFor(offer({ storeId: 'gerimas', price: 20 }))).toBe(4.99)
    expect(shippingFor(offer({ storeId: 'gerimas', price: 80 }))).toBe(0)
  })
  it('adds small-order surcharges', () => {
    expect(shippingFor(offer({ storeId: 'maxima', price: 20 }))).toBe(6.49)
    expect(shippingFor(offer({ storeId: 'maxima', price: 50 }))).toBe(2.49)
  })
  it('returns null when the fee is unknown', () => {
    expect(shippingFor(offer({ storeId: 'balticxl', price: 20 }))).toBeNull()
    expect(shippingFor(offer({ storeId: 'some-shop', price: 20 }))).toBeNull()
  })
})

describe('orderFulfilment', () => {
  it('is always free for offline (walk-in shelf) offers, regardless of the store’s online policy', () => {
    expect(orderFulfilment('maxima', 5, 'Vilnius', 'offline')).toEqual({ fee: 0, mode: 'store' })
    expect(orderFulfilment('balticxl', 5, 'Vilnius', 'offline')).toEqual({ fee: 0, mode: 'store' })
    expect(orderFulfilment('amberdrinks', 5, 'Vilnius', 'offline')).toEqual({ fee: 0, mode: 'store' })
  })

  it('waives the fee once the subtotal clears freeOver', () => {
    expect(orderFulfilment('gerimas', 20, null, 'online')).toEqual({ fee: 4.99, mode: 'delivery' })
    expect(orderFulfilment('gerimas', 80, null, 'online')).toEqual({ fee: 0, mode: 'delivery' })
  })

  it('applies small-order surcharges to the subtotal and matches pickup cities without accents', () => {
    expect(orderFulfilment('maxima', 20, null, 'online')).toEqual({ fee: 6.49, mode: 'delivery' })
    expect(orderFulfilment('maxima', 50, null, 'online')).toEqual({ fee: 2.49, mode: 'delivery' })
    expect(orderFulfilment('maxima', 20, 'klaipeda', 'online')).toEqual({ fee: 0, mode: 'pickup' })
  })

  it('prefers free pickup over courier when the store has one in the user’s city', () => {
    expect(orderFulfilment('amberdrinks', 20, 'Vilnius', 'online')).toEqual({ fee: 0, mode: 'pickup' })
    expect(orderFulfilment('amberdrinks', 20, 'Kaunas', 'online')).toEqual({ fee: 5, mode: 'delivery' })
  })

  it('returns null when no fulfilment route meets the store’s minimum order', () => {
    expect(orderFulfilment('balticxl', 29.99, null, 'online')).toBeNull()
    expect(orderFulfilment('balticxl', 29.99, 'Vilnius', 'online')).toEqual({ fee: 0, mode: 'pickup' })
    expect(orderFulfilment('balticxl', 55, 'Vilnius', 'online')).toEqual({ fee: 0, mode: 'pickup' })
  })

  it('estimates an unknown courier fee once the minimum order is met', () => {
    expect(orderFulfilment('balticxl', 55, null, 'online')).toEqual({ fee: 4.99, mode: 'delivery' })
    expect(orderFulfilment('balticxl', 120, null, 'online')).toEqual({ fee: 0, mode: 'delivery' })
  })

  it('uses the verified Vynoteka delivery and pickup rules without charging for shelf estimates', () => {
    expect(orderFulfilment('vynoteka', 10, 'Vilnius', 'online')).toEqual({ fee: 0, mode: 'pickup' })
    expect(orderFulfilment('vynoteka', 4, 'Vilnius', 'online')).toBeNull()
    expect(orderFulfilment('vynoteka', 20, null, 'online')).toEqual({ fee: 2.99, mode: 'delivery' })
    expect(orderFulfilment('vynoteka', 51, null, 'online')).toEqual({ fee: 0, mode: 'delivery' })
    expect(orderFulfilment('epromo', 10, null, 'offline')).toEqual({ fee: 0, mode: 'store' })
  })
})
