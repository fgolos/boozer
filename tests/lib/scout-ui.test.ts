import { describe, expect, it, vi, afterEach } from 'vitest'
import type { Offer } from '@/lib/scout/types'
import type { WishlistEntry } from '@/lib/types'
import { QUERY_MAX_LENGTH as API_MAX, QUERY_MIN_LENGTH as API_MIN } from '@/lib/scout/service'
import { destination, stableOrder, stockLabel } from '@/lib/scout-ui/offer-display'
import { addKeyword, excludedBy, keywordsFor, parsePrefs, recordRecent, removeKeyword, removeRecent, RECENT_LIMIT } from '@/lib/scout-ui/preferences'
import { isCandidateItem, latestReferences, matchPurchase, purchaseComparison, type PurchaseReference } from '@/lib/scout-ui/purchase-match'
import { allOffers, applySearchEvent, QUERY_MAX_LENGTH, QUERY_MIN_LENGTH, searchStarting, streamScoutSearch } from '@/lib/scout-ui/stream'
import { appendNote, findDuplicateWishes, offerNoteLines } from '@/lib/scout-ui/wishlist-prefill'

const offer = (overrides: Partial<Offer> = {}): Offer => ({
  storeId: 'drinkas',
  storeName: 'Drinkas',
  sourceId: 'drinkas',
  title: 'Aperol 0.7 l',
  url: 'https://drinkas.lt/aperol',
  urlKind: 'product',
  imageUrl: null,
  price: 15.99,
  regularPrice: null,
  volumeL: 0.7,
  packCount: 1,
  abv: 11,
  inStock: true,
  stockEvidence: 'reported',
  channel: 'online',
  updatedAt: null,
  ...overrides,
})

const wish = (id: string, text: string, notes: string | null = null): WishlistEntry =>
  ({ id, user_id: 'owner', text, notes, created_at: '2026-01-01', updated_at: '2026-01-02' })

describe('Scout preferences', () => {
  it('keeps recent searches unique, newest first and bounded', () => {
    let list = recordRecent([], 'Aperol', new Date('2026-01-01'))
    list = recordRecent(list, 'Jameson', new Date('2026-01-02'))
    list = recordRecent(list, ' aperol ', new Date('2026-01-03'))
    expect(list.map((entry) => entry.query)).toEqual(['aperol', 'Jameson'])
    expect(removeRecent(list, 'JAMESON').map((entry) => entry.query)).toEqual(['aperol'])
    const many = Array.from({ length: 30 }, (_, i) => `query ${i}`).reduce((acc, query) => recordRecent(acc, query), list)
    expect(many).toHaveLength(RECENT_LIMIT)
  })

  it('scopes excluded words to the product, ignoring sizes and word order', () => {
    let list = addKeyword([], 'Aperol 0.7 l', 'Spritz')
    list = addKeyword(list, 'aperol', 'spritz')
    expect(list).toHaveLength(1)
    expect(keywordsFor(list, 'Aperol 1 l')).toHaveLength(1)
    expect(keywordsFor(list, 'Campari')).toEqual([])
    expect(excludedBy(list, 'APEROL SPRITZ 0.75 l')?.keyword).toBe('Spritz')
    expect(excludedBy(list, 'Aperol 0.7 l')).toBeNull()
    expect(removeKeyword(list, list[0].id)).toEqual([])
  })

  it('falls back to defaults for unknown stored preferences', () => {
    expect(parsePrefs({ city: 'Atlantis', sort: 'cheapest', includeShipping: 'yes' })).toEqual({ city: 'Vilnius', sort: 'perL', includeShipping: false })
    expect(parsePrefs({ city: null, sort: 'total', includeShipping: true })).toEqual({ city: null, sort: 'total', includeShipping: true })
  })
})

describe('Scout stream state', () => {
  it('matches the search API query limits', () => {
    expect([QUERY_MIN_LENGTH, QUERY_MAX_LENGTH]).toEqual([API_MIN, API_MAX])
  })

  it('adds source results progressively and replaces a repeated source', () => {
    let state = applySearchEvent(searchStarting('Aperol'), { type: 'start', query: 'Aperol', sources: [{ id: 'drinkas', name: 'Drinkas' }, { id: 'rimi', name: 'Rimi' }] })
    expect(state.sources.map((source) => source.status)).toEqual(['pending', 'pending'])
    const result = { type: 'source' as const, sourceId: 'drinkas', sourceName: 'Drinkas', status: 'ok' as const, offers: [offer()], cached: false, fetchedAt: '2026-01-01T00:00:00Z', durationMs: 300 }
    state = applySearchEvent(state, result)
    state = applySearchEvent(state, result)
    state = applySearchEvent(state, { type: 'source', sourceId: 'rimi', sourceName: 'Rimi', status: 'error', offers: [], error: 'HTTP 503', errorKind: 'http', cached: false, fetchedAt: '2026-01-01T00:00:01Z', durationMs: 900 })
    expect(allOffers(state)).toHaveLength(1)
    expect(state.sources.map((source) => [source.id, source.status, source.count])).toEqual([['drinkas', 'ok', 1], ['rimi', 'error', 0]])
    expect(applySearchEvent(state, { type: 'done' }).done).toBe(true)
  })

  afterEach(() => vi.unstubAllGlobals())

  const streamed = (chunks: string[], init?: ResponseInit) => new Response(new ReadableStream({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(new TextEncoder().encode(chunk)))
      controller.close()
    },
  }), init)

  it('parses NDJSON split across chunks and requests a refresh only when asked', async () => {
    const fetchMock = vi.fn().mockResolvedValue(streamed(['{"type":"start","query":"Aperol","sour', 'ces":[]}\n{"type":"done"}', '\n']))
    vi.stubGlobal('fetch', fetchMock)
    const events: string[] = []
    await streamScoutSearch('Aperol 0.7 l', { refresh: true, signal: new AbortController().signal, onEvent: (event) => events.push(event.type) })
    expect(events).toEqual(['start', 'done'])
    expect(fetchMock.mock.calls[0][0]).toBe('/api/scout/search?q=Aperol+0.7+l&refresh=1')
  })

  it('reports an interrupted stream and friendly HTTP failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamed(['{"type":"start","query":"x","sources":[]}\n'])))
    await expect(streamScoutSearch('Aperol', { refresh: false, signal: new AbortController().signal, onEvent: () => {} }))
      .rejects.toThrow('The search was interrupted')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'Not authenticated' }, { status: 401 })))
    await expect(streamScoutSearch('Aperol', { refresh: false, signal: new AbortController().signal, onEvent: () => {} }))
      .rejects.toMatchObject({ status: 401, message: 'Your session has expired. Sign in again to search.' })
  })
})

describe('Scout offer display', () => {
  it('never presents inferred or unknown stock as confirmed', () => {
    expect(stockLabel(offer({ stockEvidence: 'unknown', inStock: false })).text).toBe('Stock unknown')
    expect(stockLabel(offer({ stockEvidence: 'inferred', channel: 'offline' })).text).toBe('Stock not confirmed')
    expect(stockLabel(offer({ inStock: false })).text).toBe('Out of stock')
    expect(stockLabel(offer({ channel: 'offline' })).text).toBe('In stock (retailer)')
    expect(stockLabel(offer()).text).toBe('In stock online')
  })

  it('labels the retailer link by its kind', () => {
    expect(destination(offer())?.kind).toBe('product')
    expect(destination(offer({ sourceId: 'pricelio', urlKind: undefined, url: 'https://pricelio.lt/search?q=aperol' }))?.kind).toBe('search')
    expect(destination(offer({ url: null }))).toEqual({ href: expect.stringContaining('drinkas'), kind: 'website' })
  })

  it('keeps frozen offers in place and counts new arrivals instead of inserting them', () => {
    const ranked = [{ key: 'new' }, { key: 'b' }, { key: 'a' }]
    expect(stableOrder(ranked, null)).toEqual({ items: ranked, pending: 0 })
    expect(stableOrder(ranked, ['a', 'b'])).toEqual({ items: [{ key: 'a' }, { key: 'b' }], pending: 1 })
  })
})

describe('purchase comparison', () => {
  const items = [
    { id: 'aperol', name: 'Aperol', category: 'Aperitif' },
    { id: 'monin-vanilla', name: 'Monin Vanilla', category: 'Syrup' },
    { id: 'monin-caramel', name: 'Monin Caramel', category: 'Syrup' },
  ]
  const rows = [
    { item_id: 'aperol', unit_volume_ml: 700, unit_price_eur: '17.49', purchased_at: '2026-03-01' },
    { item_id: 'aperol', unit_volume_ml: 700, unit_price_eur: '14.99', purchased_at: '2025-12-01' },
    { item_id: 'aperol', unit_volume_ml: 1000, unit_price_eur: '21.00', purchased_at: '2026-02-01' },
    { item_id: 'monin-vanilla', unit_volume_ml: 700, unit_price_eur: '9.99', purchased_at: '2026-02-01' },
    { item_id: 'monin-caramel', unit_volume_ml: null, unit_price_eur: '9.99', purchased_at: '2026-02-01' },
  ]
  const references: PurchaseReference[] = latestReferences(rows, items)

  it('loads catalogue candidates by product words', () => {
    expect(isCandidateItem('Aperol 0.7 l', 'Aperol')).toBe(true)
    expect(isCandidateItem('Monin', 'Monin Vanilla')).toBe(true)
    expect(isCandidateItem('Campari', 'Aperol')).toBe(false)
  })

  it('keeps the latest priced purchase per item and volume', () => {
    expect(references.map((reference) => [reference.itemId, reference.volumeMl, reference.unitPriceEur])).toEqual([
      ['aperol', 700, 17.49], ['aperol', 1000, 21], ['monin-vanilla', 700, 9.99],
    ])
  })

  it('compares a confident same-volume single bottle with the last paid price', () => {
    const match = matchPurchase(offer({ title: 'Aperol aperityvas 11% 0,7 l', price: 15.99 }), references)
    expect(match).toMatchObject({ itemId: 'aperol', volumeMl: 700 })
    expect(purchaseComparison(15.99, match!).text).toBe('9% cheaper than your last purchase (€17.49, 1 Mar 2026)')
    expect(purchaseComparison(19.99, match!).tone).toBe('dearer')
  })

  it('omits the comparison for other variants, volumes, packs and estimates', () => {
    expect(matchPurchase(offer({ title: 'Aperol Spritz 0.7 l' }), references)).toBeNull()
    expect(matchPurchase(offer({ title: 'Aperol 0.5 l', volumeL: 0.5 }), references)).toBeNull()
    expect(matchPurchase(offer({ packCount: 6 }), references)).toBeNull()
    expect(matchPurchase(offer({ shelfPriceEstimate: true, channel: 'offline' }), references)).toBeNull()
    expect(matchPurchase(offer({ title: 'Monin Caramel 0.7 l' }), references)).toBeNull()
    expect(matchPurchase(offer({ title: 'Monin 0.7 l' }), references)).toBeNull()
    expect(matchPurchase(offer({ title: 'Monin Vanilla sirupas 0.7 l' }), references)?.itemId).toBe('monin-vanilla')
  })
})

describe('Wishlist prefill', () => {
  const now = new Date('2026-05-04T10:00:00Z')

  it('writes concise dated provenance in the Wishlist note format', () => {
    expect(offerNoteLines(offer({ title: 'Aperol Aperitivo 11% 0,7 l', regularPrice: 18.49, validUntil: '2026-05-10' }), 'Aperol', now)).toEqual([
      '15,99 € · Aperol Aperitivo · 0,7 l · 11% · Drinkas · https://drinkas.lt/aperol',
      'Online · regular 18,49 € · until 2026-05-10',
      'Checked 2026-05-04 via Scout',
    ])
    expect(offerNoteLines(offer({ shelfPriceEstimate: true, channel: 'offline', url: 'https://pricelio.lt/x', urlKind: 'search' }), 'Aperol', now)[1])
      .toBe('In store · in-store price estimated from the online listing · https://pricelio.lt/x')
  })

  it('appends to existing notes without changing them', () => {
    expect(appendNote('Budget 15 €\nor Campari', ['line'])).toBe('Budget 15 €\nor Campari\nline')
    expect(appendNote(null, ['a', 'b'])).toBe('a\nb')
  })

  it('finds possible duplicate wishes, the originating wish first', () => {
    const wishes = [wish('campari', 'Campari'), wish('aperol', 'Aperol'), wish('flexible', 'Aperol or Campari, max 15 €')]
    expect(findDuplicateWishes(wishes, 'Aperol 0.7 l', 'Aperol 0,7 l', 'flexible').map((entry) => entry.id)).toEqual(['flexible', 'aperol'])
    expect(findDuplicateWishes(wishes, 'Jameson', 'Jameson 0.7 l')).toEqual([])
  })
})
