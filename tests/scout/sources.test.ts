import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FileCache } from '@/lib/scout/cache'
import { searchSource } from '@/lib/scout/service'
import { amberdrinks, extractAmberdrinks, parseAmberdrinks } from '@/lib/scout/sources/amberdrinks'
import { balticxl, extractBalticXl, parseBalticXl } from '@/lib/scout/sources/balticxl'
import { extractDrinkas, parseDrinkas } from '@/lib/scout/sources/drinkas'
import { gerimas, parseGerimas } from '@/lib/scout/sources/gerimas'
import { extractPricelio, parsePricelio } from '@/lib/scout/sources/pricelio'
import { parsePrike } from '@/lib/scout/sources/prike'
import { extractRimi, parseRimi, rimi } from '@/lib/scout/sources/rimi'
import {
  isSameSmartAkcijaOffer,
  mapSmartAkcijaOffer,
  matchesSmartAkcijaProduct,
  parseSmartAkcijaProduct,
  parseSmartAkcijaSearchResults,
  searchSmartAkcijaPrototype,
  smartakcija,
  toSmartAkcijaPayload,
  type SmartAkcijaOffer,
  type SmartAkcijaSearchResult,
} from '@/lib/scout/sources/smartakcija'
import { absoluteUrl, detectBlockedPage, extractionPayload, MAX_REDIRECTS, withRequestLog, type RequestRecord } from '@/lib/scout/sources/http'
import { extractVynomeka, parseVynomeka, searchVynomeka, vynomeka } from '@/lib/scout/sources/vynomeka'
import { anereta, extractWoo, parseWoo, type WooProduct } from '@/lib/scout/sources/woocommerce'
import { editCard, fixture, type CardEdit } from './fixture-edit'

const json = (name: string) => JSON.parse(fixture(name))

describe('source parsers (saved fixtures)', () => {
  it('woocommerce (anereta)', () => {
    const offers = parseWoo(json('anereta.json'), 'anereta')
    const bitter = offers.find((o) => o.title === 'Likeris Campari Bitter 1L')
    expect(bitter).toMatchObject({ price: 29.9, volumeL: 1, inStock: true, channel: 'online', storeName: 'Anereta' })
    expect(bitter?.url).toContain('anereta.lt/produktas/')
  })

  it('woocommerce (bottlery)', () => {
    expect(parseWoo(json('bottlery.json'), 'bottlery')[0]).toMatchObject({ title: 'CAMPARI', price: 29.99, volumeL: 1 })
  })

  it('woocommerce (winemaker)', () => {
    const offers = parseWoo(json('winemaker.json'), 'winemaker')
    expect(offers.find((o) => o.title.includes('Chianti'))).toMatchObject({
      price: 24.95,
      volumeL: 0.75,
      inStock: true,
      storeName: 'Wine Maker',
    })
    expect(offers.find((o) => o.title.includes('Chianti'))?.url).toBe('https://winemaker.lt/tenuta-di-nozzole-chianti-classico-docg-075l/')
  })

  it('woocommerce (prike) reads size/abv from attributes when the title has neither, and decodes entities', () => {
    const offers = parsePrike(json('prike.json'))
    expect(offers.find((o) => o.title.startsWith('Maori Bay'))).toMatchObject({ price: 9.99, volumeL: 0.75, abv: 12.5 })
    expect(offers.find((o) => o.title === 'B&G White 0% alcohol free wine')).toMatchObject({
      price: 6.99,
      regularPrice: 8.99,
      volumeL: 0.75,
      abv: 0,
    })
  })

  it('woocommerce (prike) prefers a title-stated size over the Size attribute, and skips non-bottle measurements', () => {
    const offers = parsePrike(json('prike.json'))
    expect(offers.find((o) => o.title.includes('FRENCH BLOOM'))).toMatchObject({ volumeL: 0.375, inStock: false })
    expect(offers.find((o) => o.title.includes('carafe'))).toMatchObject({ volumeL: null })
  })

  it('shopify suggest (gerimas)', () => {
    const offers = parseGerimas(json('gerimas-suggest.json'))
    expect(offers[0]).toMatchObject({ title: 'CAMPARI Bitter 1L (25%)', price: 24.99, volumeL: 1, abv: 25 })
    expect(offers[0].url).toBe('https://gerimas.lt/products/campari-bitter-1l-26')
    expect(offers[0].urlKind).toBe('product')
  })

  it('rimi html', () => {
    const offers = parseRimi(fixture('rimi.html'))
    expect(offers.map((o) => [o.price, o.volumeL])).toEqual([
      [30.69, 1],
      [25.79, 0.7],
    ])
    expect(offers[0].url).toMatch(/^https:\/\/www\.rimi\.lt\/e-parduotuve\/lt\/produktai\/.+\/p\/102195$/)
    expect(offers[0].imageUrl).toContain('cloudinary')
  })

  it('drinkas html', () => {
    const offers = parseDrinkas(fixture('drinkas.html'))
    expect(offers.length).toBeGreaterThan(3)
    expect(offers.find((o) => o.title === 'Campari Bitter 25% Vol. 1l')).toMatchObject({
      price: 23.99,
      volumeL: 1,
      inStock: true,
      url: 'https://drinkas.lt/lt/campari-bitter-25-vol-1l',
      shelfPriceEstimateEligible: false,
    })
  })

  it('baltic xl html', () => {
    const offers = parseBalticXl(fixture('balticxl.html'))
    const matchingOffers = offers.filter((o) => o.title === 'Aperityvas-Campari Bitter 25% 1L')
    expect(matchingOffers).toHaveLength(1)
    expect(offers.every((offer) => offer.channel === 'online')).toBe(true)
    expect(matchingOffers[0]).toMatchObject({
      price: 30.49,
      volumeL: 1,
      inStock: true,
      channel: 'online',
      url: 'https://www.balticxl.lt/aperityvas-campari-bitter-25-1l',
    })
  })

  it('amberdrinks html', () => {
    const offers = parseAmberdrinks(fixture('amberdrinks.html'))
    expect(offers.length).toBeGreaterThan(5)
    expect(offers.find((o) => o.title === 'Rooster Rojo Blanco')).toMatchObject({
      price: 3.09,
      volumeL: 0.05,
      abv: 38,
      inStock: true,
      channel: 'offline',
      url: 'https://www.amberdrinks.lt/tequila-rooster-rojo-blanco-0-8',
    })
    expect(offers.find((o) => o.title === 'Rooster Rojo Ahumado')).toMatchObject({ price: 33.99, volumeL: 0.7, abv: 40 })
  })

  it('vynomeka html reads split euro/cent prices, discounts and product identity', () => {
    const offers = parseVynomeka(fixture('vynomeka.html'))
    expect(offers).toHaveLength(10)
    expect(offers.every((o) => o.storeId === 'vynomeka' && o.storeName === 'Vynomeka' && o.channel === 'online')).toBe(true)
    expect(offers.find((o) => o.url === 'https://www.vynomeka.lt/viskis-jameson-07-l')).toMatchObject({
      title: 'Viskis Jameson 0,7 l',
      price: 21.95,
      regularPrice: null,
      volumeL: 0.7,
      packCount: 1,
      inStock: true,
      urlKind: 'product',
      sourceProductId: '612',
      imageUrl: 'https://www.vynomeka.lt/images/uploader/vi/384x288.g/viskis-jameson-07-l-2-1.jpg',
    })
    expect(offers.find((o) => o.title === 'Viskis Jameson 0,05 l mini')).toMatchObject({ price: 3.85, volumeL: 0.05 })
    expect(offers.find((o) => o.title === 'Putojanti arbata T Chai 0,75 l')).toMatchObject({ price: 8.45, regularPrice: 11.3 })
    expect(offers.some((o) => o.ean)).toBe(false)
  })

  it('pricelio skips online Rimi rows covered by its adapter and maps chain shelf prices', () => {
    const offers = parsePricelio(json('pricelio.json'), 'campari')
    expect(offers.map((o) => o.storeId)).toEqual(['iki', 'maxima'])
    expect(offers[1]).toMatchObject({ price: 19.99, regularPrice: 24.95, volumeL: 0.7, storeName: 'Maxima / Barbora' })
    expect(offers[1].url).toBe('https://barbora.lt/paieska?q=campari')
    expect(offers[1].urlKind).toBe('search')
  })

  it('keeps offline Rimi prices alongside the dedicated online adapter', () => {
    const offers = parsePricelio(
      [
        {
          name: 'Campari Bitter 700 ml',
          image_url: null,
          pack_size_value: 700,
          pack_size_unit: 'ml',
          best_price: 19.99,
          best_source: 'FLYER',
          store_chain: 'Rimi',
          old_price: null,
          actual_price: null,
          updated_at: null,
        },
        {
          name: 'Campari Bitter 700 ml',
          image_url: null,
          pack_size_value: 700,
          pack_size_unit: 'ml',
          best_price: 20.99,
          best_source: 'ONLINE',
          store_chain: 'Rimi',
          old_price: null,
          actual_price: null,
          updated_at: null,
        },
      ],
      'campari',
    )
    expect(offers).toHaveLength(1)
    expect(offers[0]).toMatchObject({ storeId: 'rimi', channel: 'offline', price: 19.99 })
  })

  it('pricelio json maps the Promo Cash&Carry chain to the epromo store', () => {
    const offers = parsePricelio(
      [
        {
          name: 'Alus CORONA Cero 330 ml',
          image_url: null,
          pack_size_value: 330,
          pack_size_unit: 'ml',
          best_price: 1.19,
          best_source: 'FLYER',
          store_chain: 'Promo Cash&Carry',
          old_price: 1.59,
          actual_price: null,
          updated_at: null,
        },
      ],
      'corona',
    )
    expect(offers[0]).toMatchObject({ storeId: 'epromo', storeName: 'Promo Cash&Carry', channel: 'offline', volumeL: 0.33 })
  })

  it('SmartAkcija search validates query names and requested bottle volume', () => {
    const results = parseSmartAkcijaSearchResults(fixture('smartakcija-search.html'), 'Aperol 700 ml')
    expect(results.links.map((result) => result.url)).toEqual(['https://smartakcija.lt/product/aperol-700'])
    expect(parseSmartAkcijaSearchResults(fixture('smartakcija-search.html'), 'Coca-Cola 2 l')).toEqual({ links: [], matched: 0 })
    expect(matchesSmartAkcijaProduct('Coca-Cola Zero 2 l', 'Gazuotas gД—rimas COCA-COLA ZERO, 2 l')).toBe(true)
    expect(matchesSmartAkcijaProduct('Coca-Cola 2 l', 'Gazuotas gД—rimas COCA-COLA ZERO, 2 l')).toBe(false)
    expect(matchesSmartAkcijaProduct('HendrickвЂ™s Gin 700 ml', 'HendrickвЂ™s Gin Neptunia 700 ml')).toBe(false)
  })

  describe('SmartAkcija product-page cap', () => {
    const searchPage = (count: number) =>
      `<h1>Paieška</h1>${Array.from({ length: count }, (_, i) =>
        `<a class="pcard-name-link" href="/product/aperol-${i}">Aperityvas APEROL, 11%, 0,7 l</a>`).join('')}`
    const result = (productPages: number, matchedProducts: number, offers: SmartAkcijaOffer[] = [], warning?: string): SmartAkcijaSearchResult =>
      ({ offers, rejected: [], productPages, matchedProducts, requestCount: productPages + 1, durationMs: 1, ...(warning ? { warning } : {}) })
    const vynoteka = (): SmartAkcijaOffer => ({
      ...parseSmartAkcijaProduct(fixture('smartakcija-product.html'), 'https://smartakcija.lt/product/aperityvas-aperol-11-0-7-l')
        .find((offer) => offer.storeId === 'vynoteka' && offer.channel === 'online')!,
      trusted: true,
    })
    afterEach(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })

    it('reads every link when at most four match and caps the rest without dropping the count', () => {
      for (const count of [3, 4, 6]) {
        const { links, matched } = parseSmartAkcijaSearchResults(searchPage(count), 'Aperol 700 ml')
        expect({ links: links.length, matched }, `${count} links`).toEqual({ links: Math.min(count, 4), matched: count })
      }
    })

    it('is complete below and exactly at the cap', () => {
      for (const pages of [3, 4]) {
        const payload = toSmartAkcijaPayload(result(pages, pages, [vynoteka()]))
        expect(payload.offers, `${pages} pages`).toHaveLength(1)
        expect(payload.warning, `${pages} pages`).toBeUndefined()
        expect(payload.incomplete, `${pages} pages`).toBeUndefined()
      }
    })

    it('flags unread matching products as incomplete, with or without offers, keeping other warnings', () => {
      expect(toSmartAkcijaPayload(result(4, 6, [vynoteka()]))).toMatchObject({
        offers: [{ storeId: 'vynoteka', sourceId: 'smartakcija' }],
        warning: 'only 4 of 6 matching products were read; offers on the others may be missing',
        incomplete: true,
      })
      expect(toSmartAkcijaPayload(result(4, 5, [], 'Residential proxy failed (x); used a direct connection instead.'))).toMatchObject({
        offers: [],
        warning: 'only 4 of 5 matching products were read; offers on the others may be missing; Residential proxy failed (x); used a direct connection instead.',
        incomplete: true,
      })
    })

    it('still makes one search request plus four product requests when more products match', async () => {
      vi.useFakeTimers()
      vi.stubEnv('SCOUT_SOCKS_USER', '')
      const fetchMock = vi.fn(async (url: string | URL | Request) => new Response(
        String(url).includes('/?q=') ? searchPage(9) : fixture('smartakcija-product.html'),
        { status: 200, headers: { 'content-type': 'text/html' } },
      ))
      vi.stubGlobal('fetch', fetchMock)
      const pending = searchSmartAkcijaPrototype('Aperol 700 ml', new AbortController().signal)
      await vi.runAllTimersAsync()
      const found = await pending
      vi.unstubAllEnvs()
      expect(fetchMock).toHaveBeenCalledTimes(5)
      expect(found).toMatchObject({ productPages: 4, matchedProducts: 9, requestCount: 5 })
      expect(toSmartAkcijaPayload(found)).toMatchObject({ incomplete: true, warning: expect.stringContaining('only 4 of 9') })
    })

    it('does not reuse cache entries written before capped pages were flagged', async () => {
      const cache = new FileCache(mkdtempSync(path.join(os.tmpdir(), 'scout-smartakcija-')))
      try {
        await cache.set('v1:smartakcija:aperol 700 ml', { offers: [mapSmartAkcijaOffer(vynoteka())] })
        const search = vi.fn(async () => toSmartAkcijaPayload(result(4, 6, [vynoteka()])))
        const source = { ...smartakcija, search }
        const fresh = await searchSource(source, 'Aperol 700 ml', { cache, ttlMs: 60_000 })
        const cached = await searchSource(source, 'Aperol 700 ml', { cache, ttlMs: 60_000 })
        expect(search).toHaveBeenCalledTimes(1)
        expect(fresh).toMatchObject({ cached: false, incomplete: true })
        expect(cached).toMatchObject({ cached: true, incomplete: true, warning: expect.stringContaining('only 4 of 6') })
      } finally {
        await cache.clear()
      }
    })
  })

  it('SmartAkcija product parser retains provenance and retailer offers but trusts only fresh, valid observations', () => {
    const now = new Date('2026-12-18T12:00:00.000Z')
    const offers = parseSmartAkcijaProduct(
      fixture('smartakcija-product.html'),
      'https://smartakcija.lt/product/aperityvas-aperol-11-0-7-l',
      now,
    )
    const vynoteka = offers.find((offer) => offer.storeId === 'vynoteka')
    const promo = offers.find((offer) => offer.storeId === 'epromo')
    const gruste = offers.find((offer) => offer.storeId === 'gruste')
    const wolt = offers.find((offer) => offer.storeId === 'wolt')
    const rimi = offers.find((offer) => offer.storeId === 'rimi')

    expect(vynoteka).toMatchObject({
      title: 'Aperityvas APEROL, 11%, 0,7 l',
      price: 15.99,
      volumeL: 0.7,
      ean: '8002230000302',
      channel: 'online',
      observedAt: '2026-12-18T03:00:00.000Z',
      provenanceUrl: 'https://smartakcija.lt/product/aperityvas-aperol-11-0-7-l',
      trusted: true,
    })
    expect(promo).toMatchObject({ promotional: true, validUntil: '2026-12-20T23:59:59.999Z', trusted: true })
    expect(gruste).toMatchObject({ channel: 'unknown', trusted: false })
    expect(gruste?.rejectionReasons).toEqual(expect.arrayContaining(['undated', 'promotion-validity-unknown']))
    expect(wolt?.rejectionReasons).toContain('excluded-retailer')
    expect(rimi?.rejectionReasons).toContain('stale')
  })

  it('SmartAkcija deduplication keeps distinct variants, sizes and channels separate', () => {
    const vynoteka = parseSmartAkcijaProduct(
      fixture('smartakcija-product.html'),
      'https://smartakcija.lt/product/aperityvas-aperol-11-0-7-l',
      new Date('2026-12-18T12:00:00.000Z'),
    ).find((offer) => offer.storeId === 'vynoteka')!
    const existing = {
      storeId: 'vynoteka',
      storeName: 'Vynoteka',
      sourceId: 'another-source',
      title: vynoteka.title,
      url: 'https://vynoteka.lt/aperol',
      urlKind: 'product' as const,
      imageUrl: null,
      price: 15.99,
      regularPrice: null,
      volumeL: 0.7,
      packCount: 1,
      abv: 11,
      inStock: true,
      stockEvidence: 'reported' as const,
      channel: 'online' as const,
      updatedAt: null,
    }

    expect(isSameSmartAkcijaOffer(vynoteka, existing)).toBe(true)
    expect(isSameSmartAkcijaOffer({ ...vynoteka, title: 'APEROL SPRITZ 9%, 0,7 l' }, existing)).toBe(false)
    expect(isSameSmartAkcijaOffer({ ...vynoteka, channel: 'unknown' }, existing)).toBe(false)
    expect(isSameSmartAkcijaOffer({ ...vynoteka, volumeL: 1 }, existing)).toBe(false)
  })

  it('maps trusted SmartAkcija offers to Vynoteka and in-store Promo while preserving source details', () => {
    const offers = parseSmartAkcijaProduct(
      fixture('smartakcija-product.html'),
      'https://smartakcija.lt/product/aperityvas-aperol-11-0-7-l',
      new Date('2026-12-18T12:00:00.000Z'),
    )
    const vynoteka = mapSmartAkcijaOffer(offers.find((offer) => offer.storeId === 'vynoteka')!)!
    const promo = mapSmartAkcijaOffer(offers.find((offer) => offer.storeId === 'epromo')!)!
    const gruste = offers.find((offer) => offer.storeId === 'gruste')!

    expect(vynoteka).toMatchObject({
      sourceId: 'smartakcija',
      storeId: 'vynoteka',
      channel: 'online',
      price: 15.99,
      ean: '8002230000302',
      updatedAt: '2026-12-18T03:00:00.000Z',
      provenanceUrl: 'https://smartakcija.lt/product/aperityvas-aperol-11-0-7-l',
      url: expect.stringContaining('vynoteka.lt'),
    })
    expect(promo).toMatchObject({
      storeId: 'epromo',
      channel: 'offline',
      originalChannel: 'online',
      shelfPriceEstimate: true,
      stockEvidence: 'inferred',
      promotional: true,
      validUntil: '2026-12-20T23:59:59.999Z',
    })
    expect(vynoteka.stockEvidence).toBe('reported')
    expect(mapSmartAkcijaOffer(gruste)).toBeNull()
  })
})

describe('absoluteUrl', () => {
  it('keeps product ids but strips search/tracking params', () => {
    expect(absoluteUrl('https://drinkas.lt/index.php?route=product/product&product_id=22412&search=lillet', 'https://drinkas.lt')).toBe(
      'https://drinkas.lt/index.php?route=product%2Fproduct&product_id=22412',
    )
    expect(absoluteUrl('/products/campari?_pos=1&_sid=abc&_ss=r', 'https://gerimas.lt')).toBe('https://gerimas.lt/products/campari')
  })
})


describe('source failure classification', () => {
  const htmlResponse = (body: string, status = 200, type = 'text/html') =>
    vi.fn().mockResolvedValue(new Response(body, { status, headers: { 'content-type': type } }))
  const woo = (overrides: Partial<WooProduct> = {}): WooProduct => ({
    name: 'Aperol 1L',
    permalink: 'https://www.anereta.lt/produktas/spiritinis-gerimas-aperol-1l/',
    prices: { price: '1699', regular_price: '1699', currency_minor_unit: 2 },
    is_in_stock: true,
    ...overrides,
  })
  afterEach(() => vi.unstubAllGlobals())

  it('recognises genuine empty search pages', () => {
    for (const [extract, name] of [
      [extractRimi, 'rimi-empty.html'],
      [extractDrinkas, 'drinkas-empty.html'],
      [extractBalticXl, 'balticxl-empty.html'],
      [extractVynomeka, 'vynomeka-empty.html'],
      [extractAmberdrinks, 'amberdrinks-empty.html'],
    ] as const) {
      const payload = extractionPayload(extract(fixture(name)))
      expect(payload, name).toMatchObject({ offers: [], extraction: { listings: 0, parsed: 0 } })
      expect(payload.warning, name).toBeUndefined()
    }
  })

  it('treats a page without listings or an empty-results message as a structure failure', () => {
    const changed = '<html><body><div class="new-search-layout"><article>Aperol</article></div></body></html>'
    for (const extract of [extractRimi, extractDrinkas, extractBalticXl, extractAmberdrinks, extractVynomeka]) {
      expect(() => extractionPayload(extract(changed))).toThrow(expect.objectContaining({ name: 'SourceError', kind: 'structure' }))
    }
  })

  it('keeps usable offers and warns when some listings cannot be read', () => {
    const payload = extractionPayload(
      extractWoo([woo(), woo({ name: 'Broken', prices: { price: 'abc', regular_price: '', currency_minor_unit: 2 } })], 'anereta'),
    )
    expect(payload.offers).toHaveLength(1)
    expect(payload.warning).toBe('1 of 2 listings could not be read (missing title or price)')
    expect(payload.incomplete).toBe(true)
    expect(payload.extraction).toEqual({ listings: 2, parsed: 1, unreadable: 1, missingAvailability: 0 })
  })

  it('flags missing stock status instead of silently reporting availability', () => {
    const noStock: Partial<WooProduct> = woo()
    delete noStock.is_in_stock
    const payload = extractionPayload(extractWoo([noStock as WooProduct], 'anereta'))
    expect(payload.offers[0].inStock).toBe(false)
    expect(payload.offers[0].stockEvidence).toBe('unknown')
    expect(payload.warning).toBe('1 listings had no stock status')
    expect(payload.incomplete).toBeUndefined()
  })

  it('labels whether stock was reported, inferred or unknown without changing availability', () => {
    const evidence = (offers: { stockEvidence: string }[]) => [...new Set(offers.map((o) => o.stockEvidence))]
    expect(evidence(parseRimi(fixture('rimi.html')))).toEqual(['reported'])
    expect(evidence(parseDrinkas(fixture('drinkas.html')))).toEqual(['reported'])
    expect(evidence(parseBalticXl(fixture('balticxl.html')))).toEqual(['reported'])
    expect(evidence(parseVynomeka(fixture('vynomeka.html')))).toEqual(['reported'])
    expect(evidence(parseGerimas(json('gerimas-suggest.json')))).toEqual(['reported'])
    // Pricelio and Amber Drinks list prices without stock data; offers stay in stock but are marked as inferred.
    const pricelio = parsePricelio(json('pricelio.json'), 'campari')
    const amber = parseAmberdrinks(fixture('amberdrinks.html'))
    expect(pricelio.every((o) => o.inStock && o.stockEvidence === 'inferred')).toBe(true)
    expect(amber.every((o) => o.inStock && o.stockEvidence === 'inferred')).toBe(true)
    const listings = fixture('vynomeka.html').replace(/<span class="[^"]*in-stock-icon[^"]*"[^>]*>/, '<span>')
    expect(parseVynomeka(listings).filter((o) => o.stockEvidence === 'unknown')).toHaveLength(1)
  })

  describe('stock evidence from edited real fixtures', () => {
    const DRINKAS_CARD = '.product-thumb'
    const BITTER = 'Campari Bitter 25% Vol. 1l'
    const stockOf = (offers: { title: string; inStock: boolean; stockEvidence: string }[], title: string) => {
      const offer = offers.find((o) => o.title.startsWith(title))
      return offer ? [offer.inStock, offer.stockEvidence] : 'offer missing'
    }

    it('reads Drinkas stock badges: green and orange (low stock) are available, red is sold out', () => {
      const payload = extractionPayload(extractDrinkas(fixture('drinkas.html')))
      expect(stockOf(payload.offers, BITTER)).toEqual([true, 'reported']) // green "Yra 100+ vnt."
      expect(stockOf(payload.offers, 'Campari Bitter 25% Vol. 3l su pilstymo antgaliu')).toEqual([true, 'reported']) // orange "Liko tik 1 vnt."
      expect(stockOf(payload.offers, 'Campari NEGRONI')).toEqual([false, 'reported']) // red "Išparduota"
      expect(payload.extraction).toMatchObject({ listings: 9, parsed: 9, missingAvailability: 0 })
      expect(payload.warning).toBeUndefined()
    })

    it.each<[string, CardEdit]>([
      ['a missing badge', (card) => card.find('.stock-status').remove()],
      ['a badge without a colour', (card) => card.find('.stock-status').attr('class', 'stock-status')],
      ['an unrecognised colour', (card) => card.find('.stock-status').attr('class', 'stock-status blue')],
      ['conflicting colours', (card) => card.find('.stock-status').attr('class', 'stock-status green red')],
    ])('keeps a Drinkas offer with %s visible but never as available', (_, edit) => {
      const payload = extractionPayload(extractDrinkas(editCard(fixture('drinkas.html'), DRINKAS_CARD, BITTER, edit)))
      expect(payload.offers).toHaveLength(9)
      expect(stockOf(payload.offers, BITTER)).toEqual([false, 'unknown'])
      expect(payload.extraction).toMatchObject({ listings: 9, parsed: 9, missingAvailability: 1 })
      expect(payload.warning).toBe('1 listings had no stock status')
    })

    it('reads Rimi availability from the add-to-cart and similar-products controls', () => {
      const RIMI_CARD = '.js-product-container'
      const APERITIF = 'Biteris CAMPARI APERITIF'
      const extract = (html: string) => extractionPayload(extractRimi(html))
      const edited = (edit: CardEdit) => extract(editCard(fixture('rimi.html'), RIMI_CARD, APERITIF, edit))
      // Live sold-out cards (2026-12-22) replace the cart form with this message and a similar-products button.
      const soldOutMarkup = (card: Parameters<CardEdit>[0]) => {
        card.find('.js-add-to-cart').remove()
        card.find('.card__price-wrapper').html('<p class="card__price-per"> Šiuo metu prekės nėra </p>')
        card.find('.card__details-inner').append('<button class="button -secondary -small js-open-similar-products card__similar-btn"> Peržiūrėti panašius produktus </button>')
      }

      const normal = extract(fixture('rimi.html'))
      expect(normal.offers.map((o) => [o.inStock, o.stockEvidence])).toEqual([
        [true, 'reported'],
        [true, 'reported'],
      ])
      expect(normal.warning).toBeUndefined()

      const soldOut = edited(soldOutMarkup)
      expect(stockOf(soldOut.offers, APERITIF)).toEqual([false, 'reported'])
      expect(soldOut.extraction).toMatchObject({ listings: 2, parsed: 2, missingAvailability: 0 })
      expect(soldOut.warning).toBeUndefined()

      const disabled = edited((card) => card.addClass('-disabled'))
      expect(stockOf(disabled.offers, APERITIF)).toEqual([false, 'reported'])
      expect(disabled.warning).toBeUndefined()

      const noCart = edited((card) => card.find('.js-add-to-cart').remove())
      expect(stockOf(noCart.offers, APERITIF)).toEqual([false, 'unknown'])
      expect(noCart.extraction).toMatchObject({ listings: 2, parsed: 2, missingAvailability: 1 })
      expect(noCart.warning).toBe('1 listings had no stock status')

      const conflicting = edited((card) => card.find('.card__details-inner').append('<button class="js-open-similar-products"></button>'))
      expect(stockOf(conflicting.offers, APERITIF)).toEqual([false, 'unknown'])
      expect(conflicting.warning).toBe('1 listings had no stock status')
    })

    it('reports a Baltic XL card without its in-stock icon as missing availability', () => {
      const title = 'Aperityvas-Campari Bitter 25% 1L'
      const html = editCard(fixture('balticxl.html'), '.product-item[data-pid]', title, (card) => card.find('.in-stock-icon').remove())
      const payload = extractionPayload(extractBalticXl(html))
      expect(stockOf(payload.offers, title)).toEqual([false, 'unknown'])
      expect(payload.extraction).toMatchObject({ listings: 6, parsed: 6, missingAvailability: 1 })
      expect(payload.warning).toBe('1 listings had no stock status')
    })

    it('separates SmartAkcija offers without availability from reported out-of-stock offers', () => {
      const page = fixture('smartakcija-product.html')
      const vynoteka = (html: string) =>
        parseSmartAkcijaProduct(html, 'https://smartakcija.lt/product/aperityvas-aperol-11-0-7-l', new Date('2026-12-18T12:00:00.000Z')).find(
          (o) => o.storeId === 'vynoteka',
        )!
      const soldOut = vynoteka(page.replace('schema.org/InStock', 'schema.org/OutOfStock'))
      expect(soldOut).toMatchObject({ inStock: false, stockEvidence: 'reported', trusted: false, rejectionReasons: ['not-in-stock'] })
      const unknown = vynoteka(page.replace(/"availability": "https:\/\/schema\.org\/InStock",\s*/, ''))
      expect(unknown).toMatchObject({ inStock: false, stockEvidence: 'unknown', trusted: false, rejectionReasons: ['availability-unknown'] })
    })
  })

  it('counts Pricelio items without a usable price as unreadable', () => {
    const items = json('pricelio.json')
    const extraction = extractPricelio([...items, { ...items[0], best_price: null }], 'campari')
    expect(extraction.unreadable).toBe(1)
  })

  it('does not count Amber Drinks "Starting at" bundles as unreadable', () => {
    expect(extractAmberdrinks(fixture('amberdrinks.html'))).toMatchObject({ listings: 13, unreadable: 0 })
  })

  it('classifies malformed and unexpected JSON as format errors', async () => {
    vi.stubGlobal('fetch', htmlResponse('<html>oops</html>', 200, 'application/json'))
    await expect(gerimas.search('aperol', AbortSignal.timeout(1_000))).rejects.toMatchObject({ kind: 'format' })
    vi.stubGlobal('fetch', htmlResponse('{"unexpected":true}', 200, 'application/json'))
    await expect(gerimas.search('aperol', AbortSignal.timeout(1_000))).rejects.toMatchObject({ kind: 'format' })
    vi.stubGlobal('fetch', htmlResponse('{"code":"rest_no_route"}', 200, 'application/json'))
    await expect(anereta.search('aperol', AbortSignal.timeout(1_000))).rejects.toMatchObject({ kind: 'format' })
  })

  it('classifies bot-protection pages and refused requests as access failures', async () => {
    vi.stubGlobal('fetch', htmlResponse(fixture('amberdrinks-anubis.html')))
    await expect(amberdrinks.search('stoli', AbortSignal.timeout(1_000))).rejects.toMatchObject({
      kind: 'access',
      message: 'Blocked by bot protection (Anubis human-verification page)',
    })
    vi.stubGlobal('fetch', htmlResponse('Forbidden', 403))
    await expect(rimi.search('aperol', AbortSignal.timeout(1_000))).rejects.toMatchObject({ kind: 'access', status: 403, message: 'HTTP 403' })
    vi.stubGlobal('fetch', htmlResponse('Server error', 502))
    await expect(balticxl.search('aperol', AbortSignal.timeout(1_000))).rejects.toMatchObject({ kind: 'http', status: 502 })
  })

  it('uses a neutral user agent for Amber Drinks requests', async () => {
    const fetchMock = htmlResponse(fixture('amberdrinks.html'))
    vi.stubGlobal('fetch', fetchMock)

    await amberdrinks.search('stoli', AbortSignal.timeout(1_000))

    expect(fetchMock).toHaveBeenCalledWith(
      'https://www.amberdrinks.lt/catalogsearch/result/?q=stoli',
      expect.objectContaining({ headers: expect.objectContaining({ 'user-agent': 'price-check/1.0' }) }),
    )
  })

  describe('Amber Drinks search redirects', () => {
    const SEARCH = 'https://www.amberdrinks.lt/catalogsearch/result/?q=Jameson'
    const OFF_SITE = 'https://bennet.lt/lt/whisky?brand=Tullamore+D.E.W.'
    const UNCHECKED = 'Search redirected off-site to bennet.lt; Amber Drinks results for this query were not checked'
    const signal = () => AbortSignal.timeout(1_000)
    const redirect = (location: string | null, status = 302) =>
      new Response(null, { status, headers: location ? { location } : {} })
    // Answers only the listed URLs, so any request elsewhere (e.g. the off-site destination) fails the test.
    const routes = (map: Record<string, () => Response>) => {
      const fetchMock = vi.fn(async (url: string) => {
        if (!map[url]) throw new Error(`unexpected request to ${url}`)
        return map[url]()
      })
      vi.stubGlobal('fetch', fetchMock)
      return fetchMock
    }
    const requested = (fetchMock: ReturnType<typeof routes>) => fetchMock.mock.calls.map(([url]) => url)

    it('reports an off-site redirect as unchecked coverage without requesting the destination', async () => {
      const fetchMock = routes({ [SEARCH]: () => redirect(OFF_SITE) })
      await expect(amberdrinks.search('Jameson', signal())).resolves.toEqual({ offers: [], warning: UNCHECKED, incomplete: true })
      expect(requested(fetchMock)).toEqual([SEARCH])
      expect(fetchMock).toHaveBeenCalledWith(SEARCH, expect.objectContaining({ redirect: 'manual' }))
    })

    it('does not cache the unchecked empty result', async () => {
      const fetchMock = routes({ [SEARCH]: () => redirect(OFF_SITE) })
      const cache = new FileCache(mkdtempSync(path.join(os.tmpdir(), 'scout-amber-')))
      try {
        for (let run = 1; run <= 2; run += 1) {
          await expect(searchSource(amberdrinks, 'Jameson', { cache, ttlMs: 60_000 })).resolves.toMatchObject({
            status: 'ok', offers: [], warning: UNCHECKED, incomplete: true, cached: false,
          })
        }
        expect(requested(fetchMock)).toEqual([SEARCH, SEARCH])
      } finally {
        await cache.clear()
      }
    })

    it('follows same-site redirects, including bare-domain and relative locations', async () => {
      const fetchMock = routes({
        'https://www.amberdrinks.lt/catalogsearch/result/?q=stoli': () => redirect('https://amberdrinks.lt/catalogsearch/result/?q=stoli', 301),
        'https://amberdrinks.lt/catalogsearch/result/?q=stoli': () => redirect('/catalogsearch/result/index/?q=stoli'),
        'https://amberdrinks.lt/catalogsearch/result/index/?q=stoli': () => new Response(fixture('amberdrinks.html')),
      })
      const payload = await amberdrinks.search('stoli', signal())
      expect(payload).toEqual(extractionPayload(extractAmberdrinks(fixture('amberdrinks.html'))))
      expect(payload).not.toHaveProperty('incomplete')
      expect(requested(fetchMock)).toHaveLength(3)
    })

    it('treats insecure and look-alike hosts as off-site', async () => {
      for (const [location, destination] of [
        ['http://www.amberdrinks.lt/catalogsearch/result/?q=Jameson', 'http://www.amberdrinks.lt'],
        ['https://amberdrinks.lt.example.com/search', 'amberdrinks.lt.example.com'],
        ['https://shop.amberdrinks.lt/search', 'shop.amberdrinks.lt'],
      ]) {
        const fetchMock = routes({ [SEARCH]: () => redirect(location) })
        await expect(amberdrinks.search('Jameson', signal())).resolves.toMatchObject({
          offers: [], incomplete: true, warning: expect.stringContaining(`off-site to ${destination};`),
        })
        expect(requested(fetchMock)).toEqual([SEARCH])
      }
    })

    it('stops a same-site redirect loop at the bound with a source error', async () => {
      const fetchMock = vi.fn(async () => redirect(SEARCH))
      vi.stubGlobal('fetch', fetchMock)
      await expect(amberdrinks.search('Jameson', signal())).rejects.toMatchObject({
        name: 'SourceError', kind: 'http', message: `Too many redirects (more than ${MAX_REDIRECTS})`,
      })
      expect(fetchMock).toHaveBeenCalledTimes(MAX_REDIRECTS + 1)
      routes({ [SEARCH]: () => redirect(null) })
      await expect(amberdrinks.search('Jameson', signal())).rejects.toMatchObject({ kind: 'http', status: 302 })
    })

    it('keeps HTTP errors, genuine empty results and access failures unchanged', async () => {
      routes({ [SEARCH]: () => new Response('Not found', { status: 404 }) })
      await expect(amberdrinks.search('Jameson', signal())).rejects.toMatchObject({ kind: 'http', status: 404, message: 'HTTP 404' })
      routes({ [SEARCH]: () => new Response('Server error', { status: 503 }) })
      await expect(amberdrinks.search('Jameson', signal())).rejects.toMatchObject({ kind: 'http', status: 503 })
      routes({ [SEARCH]: () => new Response(fixture('amberdrinks-anubis.html')) })
      await expect(amberdrinks.search('Jameson', signal())).rejects.toMatchObject({ kind: 'access' })

      const empty = 'https://www.amberdrinks.lt/catalogsearch/result/?q=qzxwvjkq'
      const fetchMock = routes({ [empty]: () => new Response(fixture('amberdrinks-empty.html')) })
      const cache = new FileCache(mkdtempSync(path.join(os.tmpdir(), 'scout-amber-')))
      try {
        const fresh = await searchSource(amberdrinks, 'qzxwvjkq', { cache, ttlMs: 60_000 })
        const cached = await searchSource(amberdrinks, 'qzxwvjkq', { cache, ttlMs: 60_000 })
        expect(fresh).toMatchObject({ status: 'ok', offers: [], cached: false })
        expect(fresh.warning).toBeUndefined()
        expect(fresh).not.toHaveProperty('incomplete')
        expect(cached).toMatchObject({ status: 'ok', offers: [], cached: true })
        expect(fetchMock).toHaveBeenCalledTimes(1)
      } finally {
        await cache.clear()
      }
    })
  })

  it('keeps the existing user agent for other sources', async () => {
    const fetchMock = htmlResponse(fixture('balticxl.html'))
    vi.stubGlobal('fetch', fetchMock)

    await balticxl.search('aperol', AbortSignal.timeout(1_000))

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ headers: expect.objectContaining({ 'user-agent': expect.stringContaining('Chrome/130.0') }) }),
    )
  })

  it('records requests and bodies only inside a request log', async () => {
    vi.stubGlobal('fetch', htmlResponse(fixture('balticxl-empty.html')))
    const records: RequestRecord[] = []
    await withRequestLog(records, () => balticxl.search('qzxwvjkq', AbortSignal.timeout(1_000)))
    expect(records).toEqual([expect.objectContaining({ via: 'direct', status: 200, body: expect.stringContaining('nerasta') })])
  })

  it('recognises Cloudflare challenges but not ordinary pages', () => {
    expect(detectBlockedPage('<html><head><title>Just a moment...</title></head></html>')).toBe('Cloudflare challenge page')
    expect(detectBlockedPage(fixture('rimi.html'))).toBeNull()
    expect(detectBlockedPage(fixture('vynomeka.html'))).toBeNull()
  })

  describe('vynomeka', () => {
    const card = (pid: number, price: string, stock = true) =>
      `<div class="product product-item" data-pid="${pid}"><div class="item-image-wrapper">` +
      `${stock ? '<span class="in-stock-icon">&nbsp;</span>' : ''}</div>` +
      `<a class="item-title" href="https://www.vynomeka.lt/p-${pid}"><span content="Product ${pid} 0,7 l">Product ${pid} 0,7 l</span></a>` +
      `<strong class="pr vv price">${price}&nbsp;<span>€</span></strong></div>`
    const page = (total: number, cards: string[]) =>
      `<ul id="middle_blocks"><li><h2>Ieškojote: <span>x</span>. Rasta prekių: <span class="fwb">${total}</span></h2>` +
      `<div class="product-list flex">${cards.join('')}</div></li></ul>`
    const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => card(from + i, '9<sup>99</sup>'))

    it('counts malformed split prices as unreadable instead of misreading them', () => {
      const html = fixture('vynomeka.html')
        .replace('21<sup class="fs0 fwn">95</sup>', '21<sup class="fs0 fwn">9</sup>')
        .replace('3<sup class="fs0 fwn">85</sup>', 'Kaina<sup class="fs0 fwn">85</sup>')
      const payload = extractionPayload(extractVynomeka(html))
      expect(payload.offers).toHaveLength(8)
      expect(payload.offers.some((o) => o.price > 1000)).toBe(false)
      expect(payload.warning).toBe('2 of 10 listings could not be read (missing title or price)')
    })

    it('rejects cents moved out of <sup> instead of reading prices 100x too high', () => {
      const allSmall = fixture('vynomeka.html').replaceAll('<sup class="fs0 fwn">', '<small class="fs0 fwn">').replaceAll('</sup>', '</small>')
      const payload = extractionPayload(extractVynomeka(allSmall))
      expect(payload.offers).toEqual([])
      expect(payload.warning).toBe('10 of 10 listings could not be read (missing title or price)')

      for (const cents of ['<small>85</small>', '<span>85</span>']) {
        const html = fixture('vynomeka.html').replace('3<sup class="fs0 fwn">85</sup>', `3${cents}`)
        const mini = extractionPayload(extractVynomeka(html))
        expect(mini.offers, cents).toHaveLength(9)
        expect(mini.offers.some((o) => o.price >= 100), cents).toBe(false)
        expect(mini.warning, cents).toBe('1 of 10 listings could not be read (missing title or price)')
      }
    })

    it('accepts unambiguous decimal prices', () => {
      const html = fixture('vynomeka.html')
        .replace('21<sup class="fs0 fwn">95</sup>', '21,95')
        .replace('3<sup class="fs0 fwn">85</sup>', '<span>3.85</span>')
      const payload = extractionPayload(extractVynomeka(html))
      expect(payload.warning).toBeUndefined()
      expect(payload.offers.find((o) => o.url === 'https://www.vynomeka.lt/viskis-jameson-07-l')?.price).toBe(21.95)
      expect(payload.offers.map((o) => o.price)).toContain(3.85)
    })

    it('flags listings without a stock marker', () => {
      const payload = extractionPayload(extractVynomeka(page(2, [card(1, '9<sup>99</sup>'), card(2, '5<sup>00</sup>', false)])))
      expect(payload.offers.map((o) => [o.price, o.inStock])).toEqual([
        [9.99, true],
        [5, false],
      ])
      expect(payload.warning).toBe('1 listings had no stock status')
    })

    it('reads further result pages, de-duplicates listings and keeps results when a later page fails', async () => {
      const pages: Record<string, string> = {
        'https://www.vynomeka.lt/paieska?q=Monin': page(70, [card(1, '9<sup>99</sup>'), card(2, '8<sup>50</sup>')]),
        'https://www.vynomeka.lt/paieska?q=Monin&offset=32': page(70, [card(2, '8<sup>50</sup>'), card(3, '7<sup>25</sup>')]),
      }
      const fetchPage = vi.fn(async (url: string) => {
        if (!pages[url]) throw new Error('HTTP 502')
        return pages[url]
      })
      const payload = await searchVynomeka('Monin', AbortSignal.timeout(1_000), fetchPage)
      expect(fetchPage.mock.calls.map(([url]) => url)).toEqual([
        'https://www.vynomeka.lt/paieska?q=Monin',
        'https://www.vynomeka.lt/paieska?q=Monin&offset=32',
        'https://www.vynomeka.lt/paieska?q=Monin&offset=64',
      ])
      expect(payload.offers.map((o) => o.sourceProductId)).toEqual(['1', '2', '3'])
      expect(payload.warning).toBe('results page 3 could not be loaded (HTTP 502)')
      expect(payload.incomplete).toBe(true)
    })

    it('caps pagination and warns that cheaper listings may be missing', async () => {
      const fetchPage = vi.fn(async (url: string) => {
        const offset = Number(/offset=(\d+)/.exec(url)?.[1] ?? 0)
        return page(801, range(offset + 1, offset + 32))
      })
      const payload = await searchVynomeka('vynas', AbortSignal.timeout(1_000), fetchPage)
      expect(fetchPage).toHaveBeenCalledTimes(4)
      expect(payload.offers).toHaveLength(128)
      expect(payload.warning).toBe('only the 128 most expensive of 801 results were read; refine the search')
      expect(payload.incomplete).toBe(true)
    })

    describe('46-result search with a full first page', () => {
      const first = 'https://www.vynomeka.lt/paieska?q=Monin'
      const search = (page2: string) =>
        searchVynomeka('Monin', AbortSignal.timeout(1_000), async (url) => (url === first ? page(46, range(1, 32)) : page2))

      it('reads both pages without warnings', async () => {
        const payload = await search(page(46, range(33, 46)))
        expect(payload.offers).toHaveLength(46)
        expect(payload.warning).toBeUndefined()
        expect(payload.incomplete).toBeUndefined()
        expect(payload.extraction).toMatchObject({ listings: 46, parsed: 46, unreadable: 0 })
      })

      it('tolerates legitimate overlap when stock shifts between pages', async () => {
        const payload = await search(page(46, range(31, 45)))
        expect(payload.offers).toHaveLength(45)
        expect(payload.warning).toBeUndefined()
      })

      it('warns when the second page is not recognised', async () => {
        const payload = await search('<html><body><h1>Techniniai darbai</h1></body></html>')
        expect(payload.offers).toHaveLength(32)
        expect(payload.warning).toBe('results page 2 was not recognised')
      })

      it('warns when the second page is unexpectedly empty', async () => {
        const payload = await search(page(46, []))
        expect(payload.offers).toHaveLength(32)
        expect(payload.warning).toBe('results page 2 unexpectedly had no listings')
      })

      it('warns when the second page only repeats the first', async () => {
        const payload = await search(page(46, range(1, 32)))
        expect(payload.offers).toHaveLength(32)
        expect(payload.extraction).toMatchObject({ listings: 32, parsed: 32 })
        expect(payload.warning).toBe('results page 2 only repeated earlier listings')
      })

      it('keeps the warning when the partial result is served from the cache', async () => {
        const cache = new FileCache(mkdtempSync(path.join(os.tmpdir(), 'scout-vynomeka-')))
        const source = { ...vynomeka, search: (query: string, signal: AbortSignal) => searchVynomeka(query, signal, async () => page(46, range(1, 32))) }
        try {
          const fresh = await searchSource(source, 'Monin', { cache, ttlMs: 60_000 })
          const cached = await searchSource(source, 'Monin', { cache, ttlMs: 60_000 })
          expect(fresh).toMatchObject({ cached: false, warning: 'results page 2 only repeated earlier listings' })
          expect(cached).toMatchObject({ cached: true, warning: 'results page 2 only repeated earlier listings' })
          expect(cached.offers).toHaveLength(32)
        } finally {
          await cache.clear()
        }
      })
    })

    it('warns when pages load but materially fewer results than declared were read', async () => {
      const pages: Record<string, string> = {
        'https://www.vynomeka.lt/paieska?q=Monin': page(70, range(1, 32)),
        'https://www.vynomeka.lt/paieska?q=Monin&offset=32': page(70, range(33, 40)),
        'https://www.vynomeka.lt/paieska?q=Monin&offset=64': page(70, range(41, 50)),
      }
      const payload = await searchVynomeka('Monin', AbortSignal.timeout(1_000), async (url) => pages[url])
      expect(payload.offers).toHaveLength(50)
      expect(payload.warning).toBe('only 50 of 70 expected results were read; some products may be missing')
    })

    it('distinguishes genuine empty searches from blocked or refused requests', async () => {
      vi.stubGlobal('fetch', htmlResponse(fixture('vynomeka-empty.html')))
      await expect(vynomeka.search('Disaronno', AbortSignal.timeout(1_000))).resolves.toMatchObject({ offers: [] })
      vi.stubGlobal('fetch', htmlResponse(fixture('amberdrinks-anubis.html')))
      await expect(vynomeka.search('Aperol', AbortSignal.timeout(1_000))).rejects.toMatchObject({ kind: 'access' })
      vi.stubGlobal('fetch', htmlResponse('Forbidden', 403))
      await expect(vynomeka.search('Aperol', AbortSignal.timeout(1_000))).rejects.toMatchObject({ kind: 'access', status: 403 })
    })
  })
})
