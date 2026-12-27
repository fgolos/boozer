import { StrictMode } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ScoutApp from '@/app/scout/_components/ScoutApp'
import ScoutReturn from '@/app/scout/_components/ScoutReturn'
import { forgetSearches } from '@/app/scout/_components/useScoutSearch'
import { SCOUT_SEARCH_INTENT } from '@/components/ScoutLink'
import { excludedKeywords, recentSearches, searchPrefs } from '@/lib/scout-ui/local-state'
import type { Offer, SearchStreamEvent } from '@/lib/scout/types'
import type { WishlistEntry } from '@/lib/types'

const mocks = vi.hoisted(() => ({
  params: new URLSearchParams(),
  replace: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  references: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace, push: mocks.push, back: mocks.back }),
  useSearchParams: () => mocks.params,
  usePathname: () => '/scout',
}))
vi.mock('@/lib/actions/scout', () => ({ getScoutPurchaseReferences: mocks.references }))
vi.mock('@/lib/actions/wishlist', () => ({
  createWishlistEntry: mocks.create,
  updateWishlistEntry: mocks.update,
  deleteWishlistEntry: vi.fn(),
}))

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
  shelfPriceEstimateEligible: false,
  ...overrides,
})

const SOURCES = [{ id: 'drinkas', name: 'Drinkas' }, { id: 'rimi', name: 'Rimi' }]
const ok = (sourceId: string, offers: Offer[], extra: Partial<Extract<SearchStreamEvent, { type: 'source' }>> = {}): SearchStreamEvent => ({
  type: 'source', sourceId, sourceName: sourceId === 'rimi' ? 'Rimi' : 'Drinkas', status: 'ok', offers, cached: false,
  fetchedAt: new Date().toISOString(), durationMs: 400, ...extra,
})
const failed = (sourceId: string, errorKind: 'timeout' | 'access'): SearchStreamEvent => ({
  type: 'source', sourceId, sourceName: 'Rimi', status: 'error', offers: [], error: `${errorKind} failure`, errorKind,
  cached: false, fetchedAt: new Date().toISOString(), durationMs: 20000,
})

/** A fetch whose NDJSON body the test writes event by event. */
function controllableSearches() {
  const streams: { url: string; signal: AbortSignal; send: (event: SearchStreamEvent) => void; finish: () => void }[] = []
  const fetchMock = vi.fn((url: string, init: RequestInit) => {
    let controller!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({ start: (c) => { controller = c } })
    const signal = init.signal!
    signal.addEventListener('abort', () => {
      try { controller.error(new DOMException('Aborted', 'AbortError')) } catch { /* closed */ }
    })
    streams.push({
      url,
      signal,
      send: (event) => controller.enqueue(new TextEncoder().encode(JSON.stringify(event) + '\n')),
      finish: () => controller.close(),
    })
    return Promise.resolve(new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } }))
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, streams }
}

async function deliver(stream: { send: (event: SearchStreamEvent) => void; finish: () => void }, events: SearchStreamEvent[], finish = true) {
  await act(async () => {
    events.forEach(stream.send)
    if (finish) {
      stream.send({ type: 'done' })
      stream.finish()
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const wishes: WishlistEntry[] = [
  { id: 'w-aperol', user_id: 'owner', text: 'Aperol', notes: 'Budget 16 €', created_at: '2026-01-01', updated_at: '2026-01-05' },
  { id: 'w-flex', user_id: 'owner', text: 'Aperol or Campari, max 15 €', notes: null, created_at: '2026-01-01', updated_at: '2026-01-06' },
]

async function searchFor(user: ReturnType<typeof userEvent.setup>, query: string) {
  const field = screen.getByRole('searchbox', { name: 'Search retailers' })
  await user.clear(field)
  await user.type(field, query)
  await user.click(screen.getByRole('button', { name: 'Search' }))
}

const offerCards = () => screen.queryAllByRole('article')
const cardTitles = () => offerCards().map((card) => within(card).getByRole('heading').textContent)

beforeEach(() => {
  vi.resetAllMocks()
  mocks.params = new URLSearchParams()
  mocks.references.mockResolvedValue({ success: true, data: [] })
  window.localStorage.clear()
  window.sessionStorage.clear()
  for (const stored of [recentSearches, searchPrefs, excludedKeywords]) stored.reset()
  forgetSearches()
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Scout page', () => {
  it('does not contact retailers when opened, even with a query in the URL', async () => {
    const { fetchMock } = controllableSearches()
    mocks.params = new URLSearchParams({ q: 'Aperol' })
    render(<ScoutApp wishlist={wishes} />)

    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('Aperol')
    expect(screen.getByRole('heading', { name: 'From your Wishlist' })).toBeTruthy()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(mocks.references).not.toHaveBeenCalled()
  })

  it('searches after a tap on a Scout link and sends only the product query', async () => {
    const { fetchMock } = controllableSearches()
    mocks.params = new URLSearchParams({ q: 'Aperol', wish: 'w-aperol', returnTo: '/' })
    window.sessionStorage.setItem(SCOUT_SEARCH_INTENT, 'Aperol')
    render(<ScoutApp wishlist={wishes} />)

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(fetchMock.mock.calls[0][0]).toBe('/api/scout/search?q=Aperol')
    expect(window.sessionStorage.getItem(SCOUT_SEARCH_INTENT)).toBeNull()
    expect(recentSearches.get().map((entry) => entry.query)).toEqual(['Aperol'])
  })

  it('shows offers progressively and keeps them when another source fails', async () => {
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')

    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])], false)
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])
    expect(screen.getByText(/1\/2 sources/)).toBeTruthy()

    await deliver(streams[0], [failed('rimi', 'timeout')])
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])
    expect(screen.getByText(/2\/2 sources/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Sources · 1 failed/ }))
    expect(screen.getByText('Timed out')).toBeTruthy()
    expect(mocks.replace).toHaveBeenCalledWith('/scout?q=Aperol', { scroll: false })
  })

  it('distinguishes a genuine empty result from blocked sources', async () => {
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Nonexistent')
    await deliver(streams[0], [{ type: 'start', query: 'Nonexistent', sources: SOURCES }, ok('drinkas', []), failed('rimi', 'access')])

    expect(screen.getByText('No matches from available sources')).toBeTruthy()
    expect(screen.getByText(/1 of 2 sources failed/)).toBeTruthy()
  })

  it('ignores a slower earlier search once a newer one starts', async () => {
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await searchFor(user, 'Jameson')

    expect(streams[0].signal.aborted).toBe(true)
    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])]).catch(() => {})
    await deliver(streams[1], [{ type: 'start', query: 'Jameson', sources: SOURCES }, ok('drinkas', [offer({ title: 'Jameson 0.7 l', url: 'https://drinkas.lt/jameson' })])], false)
    expect(cardTitles()).toEqual(['Jameson 0.7 l'])
  })

  it('applies an explicit bottle size, filters retailers and sorts by price per bottle or litre', async () => {
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    const page = render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol 0.7 l')
    await deliver(streams[0], [
      { type: 'start', query: 'Aperol 0.7 l', sources: SOURCES },
      ok('drinkas', [offer({ title: 'Aperol 1 l', volumeL: 1, price: 19.99, url: 'https://drinkas.lt/aperol-1' }), offer({ price: 16.49 })]),
      ok('rimi', [offer({ storeId: 'rimi', storeName: 'Rimi', sourceId: 'rimi', channel: 'offline', price: 15.49, url: 'https://rimi.lt/aperol' })]),
    ])

    expect(cardTitles()).toEqual(['Aperol 0.7 l', 'Aperol 0.7 l'])
    await user.click(screen.getByRole('button', { name: 'Remove size 700 ml' }))
    expect(cardTitles()).toHaveLength(3)
    expect(cardTitles()[0]).toBe('Aperol 1 l')

    await user.click(screen.getByRole('button', { name: '€/bottle' }))
    expect(cardTitles()[0]).toBe('Aperol 0.7 l')
    expect(searchPrefs.get().sort).toBe('total')

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.click(screen.getByRole('button', { name: /^Rimi/ }))
    expect(offerCards()).toHaveLength(1)
    expect(offerCards()[0].textContent).toContain('Rimi')
    page.unmount()
    mocks.params = new URLSearchParams({ q: 'Aperol 0.7 l' })
    render(<ScoutApp wishlist={[]} />)
    expect(offerCards()).toHaveLength(1)
    expect(offerCards()[0].textContent).toContain('Rimi')
    expect(streams).toHaveLength(1)
  })

  it('persists excluded words, counts hidden offers and reveals them temporarily', async () => {
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    const { unmount } = render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [
      { type: 'start', query: 'Aperol', sources: SOURCES },
      ok('drinkas', [offer(), offer({ title: 'Aperol Spritz 0.2 l', volumeL: 0.2, url: 'https://drinkas.lt/spritz' })]),
    ])

    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.type(screen.getByRole('textbox', { name: 'Word to exclude' }), 'spritz')
    await user.click(screen.getByRole('button', { name: 'Exclude' }))
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])
    await user.type(screen.getByRole('textbox', { name: 'Word to exclude' }), 'spritz 0.2')
    await user.click(screen.getByRole('button', { name: 'Exclude' }))
    expect(screen.getByText('1 offer hidden')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Show them' }))
    expect(cardTitles()).toHaveLength(2)
    expect(screen.getByText('Showing 1 excluded offer')).toBeTruthy()
    expect(screen.getByText('Hidden by “spritz”')).toBeTruthy()
    unmount()

    excludedKeywords.reset()
    expect(JSON.parse(window.localStorage.getItem('boozer:scout:excluded-keywords')!)).toEqual(expect.arrayContaining([
      expect.objectContaining({ keyword: 'spritz', scope: 'aperol' }),
      expect.objectContaining({ keyword: 'spritz 0.2', scope: 'aperol' }),
    ]))
    expect(excludedKeywords.get()).toHaveLength(2)
  })

  it('tells apart offers hidden by filters from no offers at all', async () => {
    excludedKeywords.set([{ id: 'aperol::0.7', scope: 'aperol', keyword: '0.7', addedAt: '2026-01-01' }])
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])])

    expect(screen.getByText('All 1 offer is hidden')).toBeTruthy()
    expect(screen.getByText('Excluded word “0.7” hides every offer found.')).toBeTruthy()
    expect(screen.queryByText('No matching offers')).toBeNull()
    // The empty state carries the only reveal action.
    expect(screen.queryByRole('button', { name: 'Show them' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Show excluded' }))
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])
  })

  it('shows no exclusion banner while nothing is hidden, keeping the words under Filters', async () => {
    excludedKeywords.set([{ id: 'aperol::spritz', scope: 'aperol', keyword: 'spritz', addedAt: '2026-01-01' }])
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])])

    expect(screen.queryByText(/offers? hidden/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Filters · 1' }))
    expect(screen.getByText('spritz')).toBeTruthy()
  })

  it('labels stock evidence and estimated shelf prices without implying local stock', async () => {
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [
      { type: 'start', query: 'Aperol', sources: SOURCES },
      ok('rimi', [
        offer({ storeId: 'rimi', storeName: 'Rimi', sourceId: 'rimi', title: 'Aperol 0.7 l', stockEvidence: 'unknown', inStock: false, url: 'https://rimi.lt/a' }),
        offer({ storeId: 'rimi', storeName: 'Rimi', sourceId: 'rimi', title: 'Aperol aperityvas 0.7 l', channel: 'offline', shelfPriceEstimate: true, stockEvidence: 'inferred', url: 'https://rimi.lt/b' }),
        offer({ storeId: 'rimi', storeName: 'Rimi', sourceId: 'rimi', title: 'Aperol Bitter 0.7 l', stockEvidence: 'inferred', url: 'https://rimi.lt/c' }),
      ]),
    ])

    const text = offerCards().map((card) => card.textContent).join('\n')
    expect(text).toContain('Stock unknown')
    expect(text).toContain('Estimated shelf price')
    expect(text).toContain('Stock not confirmed')
    expect(text).not.toMatch(/in stock at|available in|shelf price may differ/i)
    const estimate = offerCards().find((card) => card.textContent!.includes('Estimated shelf price'))!
    expect(within(estimate).getByText('Stock unknown')).toBeTruthy()
  })

  it('shows short retailer links, both prices and the source only where it adds information', async () => {
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [
      { type: 'start', query: 'Aperol', sources: [...SOURCES, { id: 'pricelio', name: 'Pricelio (Maxima, Iki, …)' }] },
      ok('drinkas', [offer()]),
      ok('pricelio', [offer({ storeId: 'maxima', storeName: 'Maxima / Barbora', sourceId: 'pricelio', channel: 'offline', title: 'Aperol aperityvas 11% 0.7 l', url: 'https://pricelio.lt/search?q=aperol', urlKind: 'search', price: 14.49 })], { sourceName: 'Pricelio (Maxima, Iki, …)' }),
    ])

    const [maxima, drinkas] = offerCards()
    expect(within(drinkas).getByRole('link', { name: 'View product at Drinkas (opens in a new tab)' }).textContent).toBe('View product')
    expect(within(maxima).getByRole('link', { name: 'Search results at Maxima / Barbora (opens in a new tab)' }).textContent).toBe('Search results')
    expect(within(maxima).getByText(/^Pricelio · /)).toBeTruthy()
    expect(within(maxima).getByText(/Maxima \/ Barbora/)).toBeTruthy()
    expect(within(drinkas).queryByText(/^Drinkas · /)).toBeNull()
    expect(within(drinkas).getByText('just now')).toBeTruthy()
    expect(within(drinkas).getByText('per bottle')).toBeTruthy()
    expect(within(drinkas).getByText(/\/L$/)).toBeTruthy()
  })

  it('compares a confidently matched offer with the last purchase', async () => {
    mocks.references.mockResolvedValue({
      success: true,
      data: [{ itemId: 'i-aperol', itemName: 'Aperol', category: 'Aperitif', volumeMl: 700, unitPriceEur: 17.49, purchasedAt: '2026-03-01' }],
    })
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [
      { type: 'start', query: 'Aperol', sources: SOURCES },
      ok('drinkas', [offer(), offer({ title: 'Aperol 1 l', volumeL: 1, url: 'https://drinkas.lt/1l' })]),
    ])

    expect(mocks.references).toHaveBeenCalledWith('Aperol')
    expect(screen.getAllByText(/than your last purchase/)).toHaveLength(1)
    expect(screen.getByText('9% cheaper than your last purchase (€17.49, 1 Mar 2026)')).toBeTruthy()
  })

  it('prefills the Wishlist form, offers duplicates and writes only on Save', async () => {
    mocks.update.mockResolvedValue({ success: true, data: wishes })
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    mocks.params = new URLSearchParams({ q: 'Aperol', wish: 'w-flex' })
    render(<ScoutApp wishlist={wishes} />)
    await user.click(screen.getByRole('button', { name: 'Search' }))
    await deliver(streams[0], [
      { type: 'start', query: 'Aperol', sources: SOURCES },
      ok('drinkas', [offer()], { cached: true, fetchedAt: '2026-05-03T21:30:00Z' }),
    ])

    await user.click(screen.getByRole('button', { name: 'Add Aperol 0.7 l to Wishlist' }))
    const choices = screen.getAllByRole('button', { name: /^Add to/ }).map((button) => button.textContent)
    expect(choices).toEqual(['Add to “Aperol or Campari, max 15 €”', 'Add to “Aperol”'])
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])

    await user.click(screen.getByRole('button', { name: 'Add Aperol 0.7 l to Wishlist' }))
    await user.click(screen.getByRole('button', { name: 'Add to “Aperol”' }))
    const notes = screen.getByRole('textbox', { name: 'Wishlist notes' }) as HTMLTextAreaElement
    expect(notes.value.split('\n')[0]).toBe('Budget 16 €')
    expect(notes.value).toContain('15,99 € · 0,7 l · 11% · Drinkas · https://drinkas.lt/aperol')
    // A cached offer keeps the date it was fetched (00:30 on 4 May in Vilnius), not today's.
    expect(notes.value.split('\n').at(-1)).toBe('Checked 2026-05-04 via Scout')
    expect(mocks.update).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(mocks.update).toHaveBeenCalledWith('w-aperol', { text: 'Aperol', notes: notes.value.trim() }, '2026-01-05')
    expect(await screen.findByText('Saved to Wishlist: “Aperol”')).toBeTruthy()
  })

  it('creates a new wish from an offer when chosen', async () => {
    mocks.create.mockResolvedValue({ success: true, data: wishes })
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Jameson 0.7 l')
    await deliver(streams[0], [{ type: 'start', query: 'Jameson 0.7 l', sources: SOURCES }, ok('drinkas', [offer({ title: 'Jameson Irish Whiskey 40% 0.7 l', abv: 40, url: 'https://drinkas.lt/j' })])])

    await user.click(screen.getByRole('button', { name: /^Add Jameson/ }))
    expect((screen.getByRole('textbox', { name: 'New wishlist item' }) as HTMLInputElement).value).toBe('Jameson')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(mocks.create).toHaveBeenCalledWith('Jameson', expect.stringContaining('Jameson Irish Whiskey · 0,7 l · 40% · Drinkas'))
  })

  it('asks to sign in again when the session has expired', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ error: 'Not authenticated' }, { status: 401 })))
    const user = userEvent.setup()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')

    expect(await screen.findByText('Your session has expired. Sign in again to search.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Sign in again' }).getAttribute('href')).toBe('/login?next=%2Fscout%3Fq%3DAperol')
  })

  it('restores the last search when returning instead of searching again', async () => {
    const user = userEvent.setup()
    const { fetchMock, streams } = controllableSearches()
    const { unmount } = render(<ScoutApp wishlist={[]} />)
    expect(document.activeElement).toBe(screen.getByRole('searchbox'))
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])])
    unmount()

    mocks.params = new URLSearchParams({ q: 'Aperol' })
    render(<ScoutApp wishlist={[]} />)
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])
    expect(document.activeElement).not.toBe(screen.getByRole('searchbox'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns to an interrupted search without restarting it or focusing the field', async () => {
    const user = userEvent.setup()
    const { fetchMock, streams } = controllableSearches()
    const page = render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    page.unmount()
    expect(streams[0].signal.aborted).toBe(true)
    mocks.params = new URLSearchParams({ q: 'Aperol' })
    render(<ScoutApp wishlist={[]} />)
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('Aperol')
    expect(document.activeElement).not.toBe(screen.getByRole('searchbox'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('finishes an arrival search under Strict Mode', async () => {
    const { fetchMock, streams } = controllableSearches()
    mocks.params = new URLSearchParams({ q: 'Aperol' })
    window.sessionStorage.setItem(SCOUT_SEARCH_INTENT, 'Aperol')
    render(<StrictMode><ScoutApp wishlist={[]} /></StrictMode>)

    await waitFor(() => expect(streams.length).toBeGreaterThan(0))
    const live = streams.filter((stream) => !stream.signal.aborted)
    expect(live).toHaveLength(1)
    await deliver(live[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])])
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])
    expect(fetchMock.mock.calls.every(([url]) => url === '/api/scout/search?q=Aperol')).toBe(true)
  })

  it('consumes a search intent even when the search is restored, so a reload does not search', async () => {
    const user = userEvent.setup()
    const { fetchMock, streams } = controllableSearches()
    const first = render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])])
    first.unmount()

    mocks.params = new URLSearchParams({ q: 'Aperol' })
    window.sessionStorage.setItem(SCOUT_SEARCH_INTENT, 'Aperol')
    const restored = render(<ScoutApp wishlist={[]} />)
    expect(window.sessionStorage.getItem(SCOUT_SEARCH_INTENT)).toBeNull()
    restored.unmount()

    forgetSearches()
    render(<ScoutApp wishlist={[]} />)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns from the header through history only after arriving from inside Boozer', async () => {
    const user = userEvent.setup()
    mocks.params = new URLSearchParams({ returnTo: '/purchases/p1/edit' })
    window.sessionStorage.setItem('boozer:scout:opened-in-app', '1')
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(3)
    const { unmount } = render(<ScoutReturn />)
    const back = screen.getByRole('link', { name: 'Back to Purchase' })
    expect(back.textContent).toBe('‹Purchase')
    await user.click(back)
    expect(mocks.back).toHaveBeenCalledTimes(1)
    expect(window.sessionStorage.getItem('boozer:scout:opened-in-app')).toBeNull()
    unmount()

    // A reload keeps an ordinary link to the origin instead of leaving Boozer through history.
    render(<ScoutReturn />)
    expect(screen.getByRole('link', { name: 'Back to Purchase' }).getAttribute('href')).toBe('/purchases/p1/edit')
  })

  it('labels the return by origin and offers none on a direct visit', () => {
    mocks.params = new URLSearchParams({ q: 'Aperol', wish: 'w-aperol', returnTo: '/' })
    const wish = render(<ScoutReturn />)
    expect(screen.getByRole('link', { name: 'Back to Wishlist' })).toBeTruthy()
    wish.unmount()

    mocks.params = new URLSearchParams({ q: 'Aperol' })
    const { container } = render(<ScoutReturn />)
    expect(container.textContent).toBe('')
  })

  it('clears a streaming search, ignores its late results and keeps the return context', async () => {
    const user = userEvent.setup()
    const { fetchMock, streams } = controllableSearches()
    mocks.params = new URLSearchParams({ returnTo: '/items' })
    render(<ScoutApp wishlist={wishes} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])], false)
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])

    await user.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(streams[0].signal.aborted).toBe(true)
    const field = screen.getByRole('searchbox', { name: 'Search retailers' }) as HTMLInputElement
    expect(field.value).toBe('')
    expect(document.activeElement).toBe(field)
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull()
    expect(mocks.replace).toHaveBeenLastCalledWith('/scout?returnTo=%2Fitems', { scroll: false })
    await deliver(streams[0], [ok('rimi', [offer({ title: 'Late Aperol' })])]).catch(() => {})
    expect(offerCards()).toHaveLength(0)
    expect(screen.getByRole('heading', { name: 'Recent searches' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'From your Wishlist' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('uses one submit action: Search for new or edited text, Refresh only for the finished query', async () => {
    const user = userEvent.setup()
    const { fetchMock, streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    const field = screen.getByRole('searchbox', { name: 'Search retailers' })
    expect((screen.getByRole('button', { name: 'Search' }) as HTMLButtonElement).disabled).toBe(true)

    await user.type(field, 'Aperol{Enter}')
    expect(fetchMock).toHaveBeenLastCalledWith('/api/scout/search?q=Aperol', expect.anything())
    const running = screen.getByRole('button', { name: 'Search' }) as HTMLButtonElement
    expect(running.disabled).toBe(true)
    expect(running.getAttribute('aria-busy')).toBe('true')

    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])])
    await user.type(field, '{Enter}')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenLastCalledWith('/api/scout/search?q=Aperol&refresh=1', expect.anything())
    await deliver(streams[1], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])])

    await user.type(field, ' Spritz')
    expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(fetchMock).toHaveBeenLastCalledWith('/api/scout/search?q=Aperol+Spritz', expect.anything())
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it.each([
    ['Бурбон для коктейлей', 'No Latin-script product words', 'button'],
    ['0.7 l', 'Only a bottle size', 'enter'],
    ['!', 'No product words', 'enter'],
  ])('explains invalid query %s without starting any search', async (query, hint, via) => {
    const user = userEvent.setup()
    const { fetchMock } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    const field = screen.getByRole<HTMLInputElement>('searchbox')
    await user.type(field, query)
    if (via === 'button') await user.click(screen.getByRole('button', { name: 'Search' }))
    else await user.keyboard('{Enter}')
    expect(screen.getByRole('alert').textContent).toContain(hint)
    expect(field.value).toBe(query)
    expect(document.activeElement).toBe(field)
    expect(field.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(mocks.references).not.toHaveBeenCalled()
    expect(recentSearches.get()).toEqual([])
  })

  it.each(['shortcut', 'arrival'])('keeps the Wishlist origin when editing an invalid %s query', async (entryPoint) => {
    const user = userEvent.setup()
    const { fetchMock } = controllableSearches()
    const wish = { ...wishes[0], text: '0.7 l' }
    if (entryPoint === 'arrival') {
      mocks.params = new URLSearchParams({ q: wish.text, wish: wish.id, returnTo: '/' })
      window.sessionStorage.setItem(SCOUT_SEARCH_INTENT, wish.text)
    }
    render(<ScoutApp wishlist={[wish]} />)
    if (entryPoint === 'shortcut') await user.click(screen.getByRole('button', { name: wish.text }))
    expect(screen.getByRole('alert').textContent).toContain('Only a bottle size')
    expect(fetchMock).not.toHaveBeenCalled()
    const field = screen.getByRole('searchbox')
    await user.clear(field)
    await user.type(field, 'Džinas Бурбон{Enter}')
    expect(mocks.replace.mock.lastCall?.[0]).toContain(`wish=${wish.id}`)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('hides a previous empty result behind an invalid new query and restores it on correction', async () => {
    const user = userEvent.setup()
    const { fetchMock, streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', []), ok('rimi', [])])
    const field = screen.getByRole<HTMLInputElement>('searchbox')
    await user.clear(field)
    await user.type(field, 'Бурбон{Enter}')
    expect(screen.getByRole('alert').textContent).toContain('No Latin-script product words')
    expect(screen.queryByRole('button', { name: 'Edit query' })).toBeNull()
    expect(screen.getByText('Results for “Aperol” are hidden until the query is fixed.')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await user.type(field, 'x')
    expect(screen.getByRole('button', { name: 'Edit query' })).toBeTruthy()
  })

  it('selects the query after zero matches but keeps retry for incomplete sources', async () => {
    const user = userEvent.setup()
    const { fetchMock, streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    const start: SearchStreamEvent = { type: 'start', query: 'Aperol', sources: SOURCES }
    await deliver(streams[0], [start, ok('drinkas', []), ok('rimi', [])])
    await user.click(screen.getByRole('button', { name: 'Edit query' }))
    const field = screen.getByRole<HTMLInputElement>('searchbox')
    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'Aperol'.length])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await user.keyboard('{Enter}')
    await deliver(streams[1], [start, ok('drinkas', [], { warning: 'Coverage limited' }), failed('rimi', 'timeout')])
    expect(screen.getByText('No matches from available sources')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit query' })).toBeNull()
    await user.click(screen.getByRole('button', { name: /Sources ·/ }))
    expect(screen.getByText('Coverage limited')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Search again' }))
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('emphasises the delivery-inclusive total that ranking uses, keeping the product price visible', async () => {
    searchPrefs.set({ city: 'Vilnius', sort: 'total', includeShipping: true })
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [
      { type: 'start', query: 'Aperol', sources: SOURCES },
      // Gėrimas.lt charges €4.99 delivery below €80; the in-store offer has no fee.
      ok('drinkas', [offer({ storeId: 'gerimas', storeName: 'Gėrimas.lt', price: 20, url: 'https://gerimas.lt/a' })]),
      ok('rimi', [offer({ storeId: 'rimi', storeName: 'Rimi', sourceId: 'rimi', channel: 'offline', price: 22, url: 'https://rimi.lt/a' })]),
    ])

    const emphasised = offerCards().map((card) => card.querySelector('p.text-base.font-semibold')?.textContent)
    expect(emphasised).toEqual(['€22.00', '€24.99'])
    const [, delivered] = offerCards()
    expect(within(delivered).getByText('incl. delivery')).toBeTruthy()
    expect(within(delivered).getByText('€20.00 per bottle')).toBeTruthy()
  })

  describe('search origin on Refresh', () => {
    // The router mock keeps the URL, as the real router does, so Refresh sees the current search's origin.
    const followUrl = () => mocks.replace.mockImplementation((url: string) => {
      mocks.params = new URLSearchParams(url.split('?')[1] ?? '')
    })
    const lastUrl = () => mocks.replace.mock.lastCall![0] as string

    it('drops a pending Edit query when a recent search starts instead', async () => {
      recentSearches.set([{ query: 'Campari', searchedAt: '2026-01-01' }])
      followUrl()
      const user = userEvent.setup()
      const { streams } = controllableSearches()
      render(<ScoutApp wishlist={wishes} />)

      await user.click(screen.getByRole('button', { name: 'Edit query: Aperol' }))
      await user.click(screen.getByRole('button', { name: 'Campari' }))
      await deliver(streams[0], [{ type: 'start', query: 'Campari', sources: SOURCES }, ok('drinkas', [offer({ title: 'Campari 0.7 l' })])])
      await user.click(screen.getByRole('button', { name: 'Refresh' }))

      expect(streams[1].url).toBe('/api/scout/search?q=Campari&refresh=1')
      expect(lastUrl()).toBe('/scout?q=Campari')
    })

    it('makes another Wishlist shortcut the origin instead of a pending Edit query', async () => {
      followUrl()
      const user = userEvent.setup()
      const { streams } = controllableSearches()
      render(<ScoutApp wishlist={wishes} />)

      await user.click(screen.getByRole('button', { name: 'Edit query: Aperol' }))
      await user.click(screen.getByRole('button', { name: 'Aperol or Campari, max 15 €' }))
      await deliver(streams[0], [{ type: 'start', query: 'Aperol or Campari, max 15 €', sources: SOURCES }, ok('drinkas', [offer()])])
      await user.click(screen.getByRole('button', { name: 'Refresh' }))

      expect(lastUrl()).toContain('wish=w-flex')
      expect(lastUrl()).not.toContain('w-aperol')
    })

    it('keeps an intentionally edited wish query as the origin, including on Refresh', async () => {
      followUrl()
      const user = userEvent.setup()
      const { streams } = controllableSearches()
      render(<ScoutApp wishlist={wishes} />)

      await user.click(screen.getByRole('button', { name: 'Edit query: Aperol' }))
      await user.type(screen.getByRole('searchbox', { name: 'Search retailers' }), ' 1 l{Enter}')
      expect(lastUrl()).toBe('/scout?q=Aperol+1+l&wish=w-aperol')
      await deliver(streams[0], [{ type: 'start', query: 'Aperol 1 l', sources: SOURCES }, ok('drinkas', [offer()])])
      await user.click(screen.getByRole('button', { name: 'Refresh' }))

      expect(streams[1].url).toBe('/api/scout/search?q=Aperol+1+l&refresh=1')
      expect(lastUrl()).toBe('/scout?q=Aperol+1+l&wish=w-aperol')
    })
  })

  it('manages recent searches, showing the latest three until asked for all', async () => {
    recentSearches.set(['Monin', 'Disaronno', 'Aperol', 'Campari', 'Jameson'].map((query) => ({ query, searchedAt: '2026-01-01' })))
    const user = userEvent.setup()
    const { fetchMock } = controllableSearches()
    render(<ScoutApp wishlist={wishes} />)
    const recentNames = () => within(screen.getByRole('heading', { name: 'Recent searches' }).closest('section')!)
      .getAllByRole('button', { name: /^Remove/ }).map((button) => button.getAttribute('aria-label'))
    expect(recentNames()).toHaveLength(3)
    await user.click(screen.getByRole('button', { name: 'Show all (5)' }))
    expect(recentNames()).toHaveLength(5)
    expect(screen.getByRole('button', { name: 'Edit query: Aperol' }).textContent).toBe('Edit query')

    await user.click(screen.getByRole('button', { name: 'Remove Disaronno from recent searches' }))
    expect(recentSearches.get().map((entry) => entry.query)).toEqual(['Monin', 'Aperol', 'Campari', 'Jameson'])
    await user.click(screen.getByRole('button', { name: 'Monin' }))
    expect(fetchMock.mock.calls[0][0]).toBe('/api/scout/search?q=Monin')
  })
})
