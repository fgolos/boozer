import { parseQuery } from '@/lib/scout/match'
import { DEFAULT_RANK_OPTIONS, heatColor, priceHeat, rankOffers } from '@/lib/scout/scoring'
import { parseDrinkas } from '@/lib/scout/sources/drinkas'
import { STORES } from '@/lib/scout/stores'
import type { Offer } from '@/lib/scout/types'
import { editCard, fixture } from './fixture-edit'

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

describe('rankOffers', () => {
  const q = parseQuery('Campari')
  const offers = [
    offer({ storeId: 'drinkas', title: 'Campari Bitter 1l', price: 23.99, volumeL: 1 }),
    offer({ storeId: 'gerimas', title: 'CAMPARI Bitter 1L', price: 24.99, volumeL: 1 }),
    offer({ storeId: 'maxima', sourceId: 'pricelio', title: 'Campari 700 ml', price: 19.99, volumeL: 0.7, regularPrice: 24.95, channel: 'offline' }),
    offer({ storeId: 'anereta', title: 'Likeris Campari Bitter Mini', price: 2.9, volumeL: null }),
    offer({ storeId: 'anereta', title: 'Cynar 0.7L', price: 18, volumeL: 0.7 }),
    offer({ storeId: 'rimi', title: 'Campari 1l', price: 15, inStock: false }),
  ]

  it('ranks by shelf price per litre by default (delivery excluded)', () => {
    const r = rankOffers(offers, q, DEFAULT_RANK_OPTIONS)
    expect(r.exact.map((o) => o.storeId)).toEqual(['rimi', 'drinkas', 'gerimas', 'maxima', 'anereta'])
    expect(r.bestValue?.storeId).toBe('drinkas')
    expect(r.lowestTotal?.storeId).toBe('maxima')
    expect(r.sizes).toEqual([0.7, 1])
  })

  it('keeps minis alongside full-size bottles and exposes every size in filters', () => {
    const mini = offer({ storeId: 'drinkas', title: 'Campari Bitter 0.05l', price: 2.99, volumeL: 0.05 })
    const withFullSize = rankOffers([...offers, mini], q, DEFAULT_RANK_OPTIONS)
    expect(withFullSize.exact.some((o) => o.volumeL === 0.05)).toBe(true)
    expect(withFullSize.sizes).toContain(0.05)

    const onlyMini = rankOffers([mini], q, DEFAULT_RANK_OPTIONS)
    expect(onlyMini.exact.map((o) => o.volumeL)).toEqual([0.05])
  })

  it('shows every matching size even when the query includes a size', () => {
    const mini = offer({ title: 'Campari 0.05L', volumeL: 0.05, price: 3 })
    const result = rankOffers([...offers, mini], parseQuery('Campari 1L'), DEFAULT_RANK_OPTIONS)
    expect(result.exact.map((o) => o.volumeL)).toContain(0.05)
    expect(result.exact.map((o) => o.volumeL)).toContain(0.7)
    expect(result.sizes).toEqual([0.05, 0.7, 1])
  })

  it('checks all name tokens before deduplication so unrelated offers cannot mask valid ones', () => {
    const result = rankOffers([
      offer({ title: 'GRADUS VODKA' }),
      offer({ title: 'KOSKENKORVA VODKA' }),
    ], parseQuery('Koskenkorva Vodka'), DEFAULT_RANK_OPTIONS)
    expect(result.exact.map((o) => o.title)).toEqual(['KOSKENKORVA VODKA'])
  })
  it('can rank by effective price per litre including shipping', () => {
    const r = rankOffers(offers, q, { ...DEFAULT_RANK_OPTIONS, includeShipping: true })
    expect(r.exact.map((o) => o.storeId)).toEqual(['rimi', 'maxima', 'drinkas', 'gerimas', 'anereta'])
    expect(r.bestValue?.storeId).toBe('maxima')
  })

  it('sorts across channels by the selected price, keeping actual shelf and online offers', () => {
    const result = rankOffers(
      [
        offer({ storeId: 'iki', channel: 'online', price: 10 }),
        offer({ storeId: 'iki', channel: 'offline', price: 18 }),
      ],
      q,
      DEFAULT_RANK_OPTIONS,
    )
    expect(result.exact.map((o) => o.channel)).toEqual(['online', 'offline'])
    expect(result.exact).toHaveLength(2)
    expect(result.bestValue?.channel).toBe('online')
    expect(result.lowestTotal?.channel).toBe('online')
  })

  it('sorts by bottle price and includes delivery when requested', () => {
    const mixed = [
      offer({ storeId: 'gerimas', price: 10, volumeL: 0.7 }),
      offer({ storeId: 'iki', channel: 'offline', price: 12, volumeL: 1 }),
    ]
    expect(rankOffers(mixed, q, { ...DEFAULT_RANK_OPTIONS, sort: 'total' }).exact.map((o) => o.storeId))
      .toEqual(['gerimas', 'iki'])
    expect(rankOffers(mixed, q, { ...DEFAULT_RANK_OPTIONS, sort: 'total', includeShipping: true, city: null }).exact.map((o) => o.storeId))
      .toEqual(['iki', 'gerimas'])
  })

  it('adds a shelf estimate for a known physical retailer when no matching shelf observation exists', () => {
    const result = rankOffers(
      [offer({ storeId: 'rimi', title: 'Campari Bitter 1l', shelfPriceEstimateEligible: true })],
      q,
      DEFAULT_RANK_OPTIONS,
    )
    expect(result.exact.map((o) => [o.channel, o.shelfPriceEstimate, o.originalChannel, o.stockEvidence])).toEqual([
      ['offline', true, 'online', 'inferred'],
      ['online', undefined, undefined, 'reported'],
    ])
  })

  it('prefers an actual shelf observation, preserves the online offer, and does not infer a store from an unknown retailer', () => {
    const actualShelf = rankOffers(
      [
        offer({ storeId: 'rimi', title: 'Campari Bitter 1l', shelfPriceEstimateEligible: true }),
        offer({ storeId: 'rimi', title: 'Campari Bitter 1l', channel: 'offline', price: 21 }),
      ],
      q,
      DEFAULT_RANK_OPTIONS,
    )
    expect(actualShelf.exact.map((o) => [o.channel, o.price, o.shelfPriceEstimate])).toEqual([
      ['online', 20, undefined],
      ['offline', 21, undefined],
    ])

    const unavailableShelf = rankOffers(
      [
        offer({ storeId: 'rimi', title: 'Campari Bitter 1l', shelfPriceEstimateEligible: true }),
        offer({ storeId: 'rimi', title: 'Campari Bitter 1l', channel: 'offline', inStock: false }),
      ],
      q,
      DEFAULT_RANK_OPTIONS,
    )
    expect(unavailableShelf.exact.some((o) => o.channel === 'offline' && o.shelfPriceEstimate)).toBe(true)

    const unknownStore = rankOffers(
      [offer({ storeId: 'pickup-only-shop', shelfPriceEstimateEligible: true })],
      q,
      DEFAULT_RANK_OPTIONS,
    )
    expect(unknownStore.exact.map((o) => o.channel)).toEqual(['online'])
  })

  it('does not convert explicitly online-only offers', () => {
    const result = rankOffers(
      [offer({ storeId: 'drinkas', shelfPriceEstimateEligible: false })],
      q,
      DEFAULT_RANK_OPTIONS,
    )
    expect(result.exact.map((o) => o.channel)).toEqual(['online'])
  })

  it('keeps unknown-stock offers visible but never picks them or estimates a shelf price from them', () => {
    const BITTER = 'Campari Bitter 25% Vol. 1l'
    const MINI = 'Campari Bitter 25% Vol. 0.05l'
    const withoutBadge = (html: string, title: string) => editCard(html, '.product-thumb', title, (card) => card.find('.stock-status').remove())
    const rank = (html: string) => rankOffers(parseDrinkas(html), parseQuery('Campari Bitter'), DEFAULT_RANK_OPTIONS)

    const reported = rank(fixture('drinkas.html'))
    expect([reported.bestValue?.title, reported.lowestTotal?.title]).toEqual([BITTER, BITTER])
    expect(reported.exact.some((o) => o.title === MINI && o.shelfPriceEstimate)).toBe(true)

    const unknown = rank(withoutBadge(withoutBadge(fixture('drinkas.html'), BITTER), MINI))
    expect(unknown.exact.filter((o) => o.title === BITTER || o.title === MINI).map((o) => [o.title, o.channel, o.inStock, o.stockEvidence])).toEqual(
      expect.arrayContaining([
        [BITTER, 'online', false, 'unknown'],
        [MINI, 'online', false, 'unknown'],
      ]),
    )
    expect(unknown.exact.filter((o) => o.title === BITTER || o.title === MINI)).toHaveLength(2)
    expect(unknown.exact.some((o) => o.shelfPriceEstimate)).toBe(false)
    for (const pick of [unknown.bestValue, unknown.lowestTotal]) {
      expect(pick).toMatchObject({ inStock: true, stockEvidence: 'reported' })
      expect([BITTER, MINI]).not.toContain(pick?.title)
    }
  })

  it('filters by one or more sizes at once', () => {
    expect(rankOffers(offers, q, { ...DEFAULT_RANK_OPTIONS, sizeFilter: [0.7] }).exact.map((o) => o.storeId)).toEqual(['maxima'])
    expect(rankOffers(offers, q, { ...DEFAULT_RANK_OPTIONS, sizeFilter: [0.7, 1] }).exact.map((o) => o.storeId)).toEqual([
      'rimi',
      'drinkas',
      'gerimas',
      'maxima',
    ])
  })

  it('computes discount, free-delivery threshold and min-order flags', () => {
    const r = rankOffers(
      [...offers, offer({ storeId: 'iki', sourceId: 'pricelio', title: 'Campari 1L', price: 25 })],
      q,
      DEFAULT_RANK_OPTIONS,
    )
    const maxima = r.exact.find((o) => o.storeId === 'maxima')!
    expect(maxima.discountPct).toBe(20)
    const gerimas = r.exact.find((o) => o.storeId === 'gerimas')!
    expect(gerimas.freeShippingFrom).toBe(80)
    expect(r.exact.find((o) => o.storeId === 'iki')!.belowMinOrder).toBeNull()
  })

  it.each([79.99, 80, 80.01])('handles the free-delivery threshold at a price of %s', (price) => {
    const ranked = rankOffers(
      [offer({ storeId: 'gerimas', price })],
      q,
      DEFAULT_RANK_OPTIONS,
    ).exact[0]
    expect(ranked.freeShippingFrom).toBe(price < 80 ? 80 : null)
    expect(ranked.shipping).toBe(price < 80 ? 4.99 : 0)
  })

  it('prefers full-size bottles for lowest total unless only minis exist', () => {
    const mini = offer({ storeId: 'gerimas', title: 'Campari 0.05l', price: 3, volumeL: 0.05 })
    expect(rankOffers([...offers, mini], q, DEFAULT_RANK_OPTIONS).lowestTotal?.storeId).toBe('maxima')
    expect(rankOffers([mini], q, DEFAULT_RANK_OPTIONS).lowestTotal?.title).toBe('Campari 0.05l')
  })

  it('estimates unknown delivery fees instead of treating them as free', () => {
    const r = rankOffers([offer({ storeId: 'balticxl', price: 20 })], q, { ...DEFAULT_RANK_OPTIONS, city: null })
    expect(r.exact[0].shippingEstimated).toBe(true)
    expect(r.exact[0].effectiveTotal).toBeCloseTo(24.99)
  })

  describe('pickup', () => {
    const drinkas = offer({ storeId: 'drinkas', price: 23.99 })
    const baltic = offer({ storeId: 'balticxl', price: 21.99 })
    const rimi = offer({ storeId: 'rimi', price: 25 })

    it('uses free pickup in my city instead of courier delivery', () => {
      const r = rankOffers([drinkas, baltic, rimi], q, DEFAULT_RANK_OPTIONS)
      const b = r.exact.find((o) => o.storeId === 'balticxl')!
      expect(b.fulfilment).toBe('pickup')
      expect(b.effectiveTotal).toBe(21.99)
      expect(b.pickupHere?.address).toMatch(/Pelesos/)
      expect(b.belowMinOrder).toBeNull()
      expect(b.freeShippingFrom).toBeNull()
      const rm = r.exact.find((o) => o.storeId === 'rimi')!
      expect(rm.fulfilment).toBe('pickup')
      expect(rm.belowMinOrder).toBeNull() // pickup minimum is 19.99, not the 29.99 delivery minimum
      expect(r.bestValue?.storeId).toBe('balticxl')
    })

    it('keeps BalticXL delivery minimums when pickup is unavailable', () => {
      const b = rankOffers([baltic], q, { ...DEFAULT_RANK_OPTIONS, city: null }).exact[0]
      expect(b.fulfilment).toBe('delivery')
      expect(b.belowMinOrder).toBe(50)
    })

    it('uses free Amber Drinks and Bottlery store pickup in supported cities', () => {
      const amber = rankOffers(
        [offer({ storeId: 'amberdrinks', price: 25 })],
        q,
        { ...DEFAULT_RANK_OPTIONS, city: 'Vilnius' },
      ).exact[0]
      expect(amber.fulfilment).toBe('pickup')
      expect(amber.pickupHere?.address).toBe('Metalo g. 2B')
      expect(amber.effectiveTotal).toBe(25)

      const bottlery = rankOffers(
        [offer({ storeId: 'bottlery', price: 25 })],
        q,
        { ...DEFAULT_RANK_OPTIONS, city: 'Kaunas' },
      ).exact[0]
      expect(bottlery.fulfilment).toBe('pickup')
      expect(bottlery.pickupHere?.count).toBe(4)
      expect(bottlery.effectiveTotal).toBe(25)
    })

    it('uses free pickup for IKI and Maxima/Barbora in supported cities', () => {
      const iki = rankOffers(
        [offer({ storeId: 'iki', sourceId: 'pricelio', price: 25 })],
        q,
        { ...DEFAULT_RANK_OPTIONS, city: 'Vilnius' },
      ).exact[0]
      expect(iki.fulfilment).toBe('pickup')
      expect(iki.effectiveTotal).toBe(25)
      expect(iki.belowMinOrder).toBeNull()

      const maxima = rankOffers(
        [offer({ storeId: 'maxima', sourceId: 'pricelio', price: 25 })],
        q,
        { ...DEFAULT_RANK_OPTIONS, city: 'Kaunas' },
      ).exact[0]
      expect(maxima.fulfilment).toBe('pickup')
      expect(maxima.effectiveTotal).toBe(25)
      expect(maxima.belowMinOrder).toBeNull()
    })

    it('records Prike walk-in access and free pickup in Vilnius', () => {
      expect(STORES.prike.channels).toEqual(['online', 'offline'])
      const prike = rankOffers(
        [offer({ storeId: 'prike', price: 25 })],
        q,
        { ...DEFAULT_RANK_OPTIONS, city: 'Vilnius' },
      ).exact[0]
      expect(prike.fulfilment).toBe('pickup')
      expect(prike.effectiveTotal).toBe(25)
    })

    it('does not count pickup in another city, but reports where it is', () => {
      const d = rankOffers([drinkas], q, DEFAULT_RANK_OPTIONS).exact[0]
      expect(d.fulfilment).toBe('delivery')
      expect(d.shipping).toBe(4.99)
      expect(d.pickupElsewhere).toEqual(['Kaunas'])
      const inKaunas = rankOffers([drinkas], q, { ...DEFAULT_RANK_OPTIONS, city: 'kaunas' }).exact[0]
      expect(inKaunas.fulfilment).toBe('pickup')
      expect(inKaunas.effectiveTotal).toBe(23.99)
    })
  })

  it('gives every offer a unique key', () => {
    const same = { storeId: 'iki', sourceId: 'pricelio', url: 'https://x/search', volumeL: 0.5 }
    const r = rankOffers(
      [offer({ ...same, title: 'Campari A 0.5l', price: 10 }), offer({ ...same, title: 'Campari A 0.5l', price: 10, channel: 'offline' })],
      q,
      DEFAULT_RANK_OPTIONS,
    )
    expect(new Set(r.exact.map((o) => o.key)).size).toBe(2)
  })

  it('dedupes identical offers reported by two sources', () => {
    const dupes = [offer({}), offer({ sourceId: 'pricelio' })]
    expect(rankOffers(dupes, q, DEFAULT_RANK_OPTIONS).exact).toHaveLength(1)
  })

  it('keeps distinct products that coincidentally share a store, size, and price', () => {
    const query = parseQuery('Misty Cove')
    const sauvignon = offer({ title: 'MISTY COVE Marlborough Sauvignon Blanc 0.75l', price: 16.95, volumeL: 0.75 })
    const pinotGris = offer({ title: 'MISTY COVE Marlborough Pinot Gris 0.75l', price: 16.95, volumeL: 0.75 })
    const result = rankOffers([sauvignon, pinotGris], query, DEFAULT_RANK_OPTIONS)
    expect(result.exact.map((o) => o.title)).toEqual([sauvignon.title, pinotGris.title])
  })

  it('keeps different EANs for otherwise identical listings but dedupes when one source omits EAN', () => {
    const smartAkcija = offer({ title: 'Campari Bitter 1L', price: 20, ean: '8000040000802' })
    const anotherSku = { ...smartAkcija, sourceId: 'other', ean: '8000040000803' }
    const noEan = { ...smartAkcija, sourceId: 'pricelio', ean: undefined }
    expect(rankOffers([smartAkcija, anotherSku], q, DEFAULT_RANK_OPTIONS).exact).toHaveLength(2)
    expect(rankOffers([smartAkcija, noEan], q, DEFAULT_RANK_OPTIONS).exact).toHaveLength(1)
  })

  it('preserves single bottles and multipacks as distinct products', () => {
    const first = offer({ title: 'Campari Bitter 1L', packCount: 1 })
    const second = { ...first, sourceId: 'other', packCount: 6 }
    expect(rankOffers([first, second], q, DEFAULT_RANK_OPTIONS).exact).toHaveLength(2)
  })

  it('preserves known distinct products when their listings have different EANs', () => {
    const first = offer({ title: 'Campari Bitter 1L', ean: '8000040000802' })
    const second = { ...first, sourceId: 'other', ean: '8000040000803' }
    expect(rankOffers([first, second], q, DEFAULT_RANK_OPTIONS).exact).toHaveLength(2)
  })
})

describe('priceHeat', () => {
  it('maps values into 0..1 and to colors', () => {
    expect(priceHeat(10, { min: 10, max: 20 })).toBe(0)
    expect(priceHeat(20, { min: 10, max: 20 })).toBe(1)
    expect(priceHeat(null, { min: 10, max: 20 })).toBeNull()
    expect(heatColor(0)).toBe('hsl(140 70% 38%)')
  })
})
