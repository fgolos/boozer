import { calculateOrderCost, OrderCostError, type OrderLine } from '@/lib/scout/order-cost'

const line = (retailer_id: string, subtotal_eur: number, channel: OrderLine['channel'] = 'delivery'): OrderLine =>
  ({ retailer_id, subtotal_eur, channel })
const one = (order: OrderLine, city = 'Vilnius') => calculateOrderCost([order], city).retailers[0]

describe('calculateOrderCost thresholds (one cent below, at and above)', () => {
  it.each([
    [79.99, 4.99, 84.98, 0.01],
    [80, 0, 80, undefined],
    [80.01, 0, 80.01, undefined],
  ])('Gėrimas free delivery from €80: subtotal %s', (subtotal, fee, total, remaining) => {
    const cost = calculateOrderCost([line('gerimas', subtotal)], 'Vilnius')
    expect(cost.status).toBe('payable')
    expect(cost.retailers[0].fees).toEqual([expect.objectContaining({ kind: 'delivery', amount_eur: fee, status: 'known' })])
    expect(cost.total_eur).toBe(total)
    expect(cost.retailers[0].remaining_for_free_delivery_eur).toBe(remaining)
  })

  it.each([
    [39.98, true],
    [39.99, false],
    [40, false],
  ])('Maxima small-basket surcharge under €39.99: subtotal %s', (subtotal, surcharge) => {
    const retailer = one(line('maxima', subtotal))
    expect(retailer.fees.some((fee) => fee.kind === 'small_order' && fee.amount_eur === 4)).toBe(surcharge)
    expect(retailer.estimated_total_eur).toBe(Math.round((subtotal + 2.49 + (surcharge ? 4 : 0)) * 100) / 100)
  })

  it('keeps Maxima\'s slot-dependent fee and unpriced packaging out of a payable total, even with free delivery', () => {
    for (const subtotal of [69.98, 69.99, 70]) {
      const cost = calculateOrderCost([line('maxima', subtotal)], 'Vilnius')
      expect(cost.status).toBe('estimated')
      expect(cost.total_eur).toBeNull()
      expect(cost.retailers[0].fees).toContainEqual(expect.objectContaining({ kind: 'extra', amount_eur: null, status: 'unknown' }))
    }
    expect(one(line('maxima', 69.98)).fees[0]).toMatchObject({ amount_eur: 2.49, status: 'estimated' })
    expect(one(line('maxima', 69.99)).fees[0]).toMatchObject({ amount_eur: 0, status: 'known' })
  })

  it.each([
    [49.99, false, undefined],
    [50, true, 54.99],
    [99.99, true, 104.98],
  ])('Baltic XL delivery: €50 minimum and a checkout-only fee (subtotal %s)', (subtotal, feasible, estimated) => {
    const cost = calculateOrderCost([line('balticxl', subtotal)], 'Vilnius')
    expect(cost.retailers[0].feasible).toBe(feasible)
    expect(cost.total_eur).toBeNull()
    expect(cost.retailers[0].estimated_total_eur).toBe(estimated)
    if (!feasible) {
      expect(cost.status).toBe('infeasible')
      expect(cost.retailers[0].shortfall_eur).toBe(0.01)
      expect(cost.estimated_total_eur).toBeUndefined()
    } else {
      expect(cost.retailers[0].fees[0]).toMatchObject({ kind: 'delivery', amount_eur: 4.99, status: 'estimated' })
    }
  })

  it('Baltic XL delivery is free and payable from €100', () => {
    expect(calculateOrderCost([line('balticxl', 100)], 'Vilnius')).toMatchObject({ status: 'payable', total_eur: 100, fees_eur: 0 })
  })

  it.each([
    [19.98, false],
    [19.99, true],
    [20, true],
  ])('Rimi pickup minimum €19.99: subtotal %s', (subtotal, feasible) => {
    const retailer = one(line('rimi', subtotal, 'pickup'))
    expect(retailer.feasible).toBe(feasible)
    expect(retailer.total_eur).toBe(feasible ? subtotal : null)
  })
})

describe('calculateOrderCost channels', () => {
  it('treats routine Baltic XL pickup in Vilnius as free with no minimum', () => {
    expect(calculateOrderCost([line('balticxl', 12.5, 'pickup')], 'Vilnius')).toMatchObject({ status: 'payable', total_eur: 12.5 })
  })

  it('rejects pickup where the retailer has no pickup point and names its pickup cities', () => {
    const retailer = one(line('balticxl', 120, 'pickup'), 'Kaunas')
    expect(retailer).toMatchObject({ feasible: false, total_eur: null, pickup_in_city: false, pickup_cities: ['Vilnius'] })
  })

  it('rejects channels a retailer does not offer', () => {
    expect(one(line('gerimas', 30, 'store')).feasible).toBe(false)
    expect(one(line('gerimas', 30, 'pickup')).feasible).toBe(false)
    expect(one(line('epromo', 30, 'delivery')).feasible).toBe(false)
  })

  it('keeps walk-in, click & collect and delivery distinct for a walk-in-only retailer (ePromo)', () => {
    expect(one(line('epromo', 30, 'store'))).toMatchObject({ feasible: true, total_eur: 30, fees: [], warnings: [] })
    expect(one(line('epromo', 30, 'store'), 'Utena').warnings[0]).toContain('No listed Promo Cash&Carry shop in Utena')
    const pickup = one(line('epromo', 30, 'pickup'))
    expect(pickup).toMatchObject({ feasible: false, total_eur: null })
    expect(pickup.issues).toContain('Promo Cash&Carry offers no click & collect.')
    expect(one(line('epromo', 30, 'delivery')).issues).toContain('Promo Cash&Carry does not deliver.')
  })

  it('keeps routine Baltic XL pickup and walk-in in Vilnius alongside delivery', () => {
    expect(one(line('balticxl', 30, 'pickup'))).toMatchObject({ feasible: true, total_eur: 30, fees: [{ kind: 'pickup', amount_eur: 0, status: 'known' }] })
    expect(one(line('balticxl', 30, 'store'))).toMatchObject({ feasible: true, total_eur: 30, warnings: [] })
    expect(one(line('balticxl', 30, 'delivery'))).toMatchObject({ feasible: false, minimum_order_eur: 50 })
    expect(one(line('gerimas', 30, 'delivery'))).toMatchObject({ feasible: true, total_eur: 34.99 })
  })
})

describe('calculateOrderCost retailers without a maintained policy', () => {
  it('costs a Pricelio chain (Aibė) at its walk-in price and marks the policy unknown', () => {
    const retailer = one(line('aibe', 8.99, 'store'))
    expect(retailer).toMatchObject({ retailer_id: 'aibe', retailer: 'aibe', policy: 'unknown', feasible: true, total_eur: 8.99, fees: [], pickup_in_city: null })
    expect(retailer.warnings[0]).toContain('shop locations in Vilnius and shelf prices are unverified')
  })

  it.each(['delivery', 'pickup'] as const)('never invents %s fees or feasibility for it', (channel) => {
    const cost = calculateOrderCost([line('aibe', 8.99, channel)], 'Vilnius')
    expect(cost).toMatchObject({ status: 'unverified', total_eur: null, fees_eur: null })
    expect(cost.estimated_total_eur).toBeUndefined()
    expect(cost.retailers[0]).toMatchObject({ feasible: null, total_eur: null, cost_status: 'unknown',
      fees: [{ kind: channel, amount_eur: null, status: 'unknown' }] })
    expect(cost.retailers[0].estimated_total_eur).toBeUndefined()
  })

  it('keeps it in a mixed plan without an exact payable total', () => {
    const cost = calculateOrderCost([line('aibe', 8.99, 'store'), line('gerimas', 75.5)], 'Vilnius')
    expect(cost).toMatchObject({ status: 'payable', merchandise_eur: 84.49, fees_eur: 4.99, total_eur: 89.48 })
    expect(cost.retailers.map((retailer) => retailer.policy)).toEqual(['unknown', 'maintained'])
    expect(cost.notes.join(' ')).toContain('policy "unknown"')
    const delivered = calculateOrderCost([line('aibe', 8.99, 'delivery'), line('gerimas', 75.5)], 'Vilnius')
    expect(delivered).toMatchObject({ status: 'unverified', total_eur: null })
    expect(delivered.retailers[1].total_eur).toBe(80.49)
    const infeasible = calculateOrderCost([line('aibe', 8.99, 'delivery'), line('balticxl', 20)], 'Vilnius')
    expect(infeasible.status).toBe('infeasible')
  })

  it('costs walk-in purchases at the shelf price and only warns about a shop in another city', () => {
    const retailer = one(line('drinkas', 30, 'store'))
    expect(retailer).toMatchObject({ feasible: true, total_eur: 30, fees: [] })
    expect(retailer.warnings[0]).toContain('Kaunas')
  })

  it('never makes an empty order payable', () => {
    expect(calculateOrderCost([line('gerimas', 0)], 'Vilnius').status).toBe('infeasible')
  })

  it('reports an unknown minimum as minimum_met with a null minimum, not as a confirmed minimum (UAT-28)', () => {
    expect(one(line('aibe', 8.99, 'pickup'))).toMatchObject({ minimum_order_eur: null, minimum_met: true, feasible: null })
  })
})

describe('calculateOrderCost retailer ID aliases (UAT-29)', () => {
  it('resolves promo to the maintained walk-in-only epromo policy', () => {
    const [store, pickup, delivery] = (['store', 'pickup', 'delivery'] as const).map((channel) => one(line('promo', 19.99, channel)))
    expect(store).toMatchObject({ retailer_id: 'epromo', retailer: 'Promo Cash&Carry', policy: 'maintained', feasible: true, total_eur: 19.99 })
    expect(store.warnings[0]).toBe('retailer_id "promo" was resolved to "epromo".')
    for (const cost of [pickup, delivery]) expect(cost).toMatchObject({ retailer_id: 'epromo', policy: 'maintained', feasible: false, total_eur: null })
  })

  it('resolves exact display-name slugs and leaves canonical IDs without an alias warning', () => {
    expect(one(line('promo-cash-carry', 10, 'store')).retailer_id).toBe('epromo')
    expect(one(line('barbora', 60, 'delivery'))).toMatchObject({ retailer_id: 'maxima', policy: 'maintained' })
    expect(one(line('baltic-xl', 30, 'pickup'))).toMatchObject({ retailer_id: 'balticxl', total_eur: 30 })
    expect(one(line('epromo', 10, 'store')).warnings).not.toContainEqual(expect.stringContaining('resolved'))
  })

  it.each(['aibe', 'prom', 'promos', 'e-promo'])('never fuzzily matches %s to a maintained retailer', (id) => {
    expect(one(line(id, 10, 'delivery'))).toMatchObject({ retailer_id: id, policy: 'unknown', feasible: null })
  })

  it('rejects an alias and its canonical ID on the same channel as a duplicate', () => {
    expect(() => calculateOrderCost([line('promo', 10, 'store'), line('epromo', 5, 'store')], 'Vilnius'))
      .toThrow('Duplicate store order for epromo')
    expect(calculateOrderCost([line('promo', 10, 'store'), line('epromo', 5, 'delivery')], 'Vilnius').retailers).toHaveLength(2)
  })
})

describe('calculateOrderCost totals', () => {
  it('adds multi-retailer plans in whole cents', () => {
    const cost = calculateOrderCost([line('gerimas', 0.1), line('vynoteka', 10.2, 'pickup'), line('amberdrinks', 20.2, 'store')], 'Vilnius')
    expect(cost).toMatchObject({ status: 'payable', merchandise_eur: 30.5, fees_eur: 4.99, total_eur: 35.49 })
    expect(cost.retailers.map((retailer) => retailer.total_eur)).toEqual([5.09, 10.2, 20.2])
  })

  it('withholds payable totals when any part is estimated or infeasible', () => {
    const estimated = calculateOrderCost([line('gerimas', 85), line('balticxl', 60)], 'Vilnius')
    expect(estimated).toMatchObject({ status: 'estimated', total_eur: null, fees_eur: null, estimated_total_eur: 149.99 })
    const infeasible = calculateOrderCost([line('gerimas', 85), line('balticxl', 40)], 'Vilnius')
    expect(infeasible).toMatchObject({ status: 'infeasible', total_eur: null, merchandise_eur: 125 })
    expect(infeasible.estimated_total_eur).toBeUndefined()
  })

  it.each([
    [[line('gerimas', 10.005)], 'Invalid EUR amount'],
    [[line('gerimas', -1)], 'Invalid EUR amount'],
    [[line('gerimas', 10), line('gerimas', 5)], 'Duplicate delivery order'],
    [[line('vynoteka.lt', 10)], 'Invalid retailer ID'],
    [[line('Aibe', 10, 'store')], 'Invalid retailer ID'],
    [[], 'Provide 1–15'],
  ])('rejects invalid plans instead of rounding them (%#)', (lines, message) => {
    expect(() => calculateOrderCost(lines, 'Vilnius')).toThrow(OrderCostError)
    expect(() => calculateOrderCost(lines, 'Vilnius')).toThrow(message)
  })
})
