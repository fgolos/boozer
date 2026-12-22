import { StrictMode } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ScoutApp from '@/app/scout/_components/ScoutApp'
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

    expect(screen.getByText('No matching offers')).toBeTruthy()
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
    render(<ScoutApp wishlist={[]} />)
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
    expect(screen.getByText('1 hidden by “spritz”')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Show them' }))
    expect(cardTitles()).toHaveLength(2)
    expect(screen.getByText('Hidden by “spritz”')).toBeTruthy()
    unmount()

    excludedKeywords.reset()
    expect(JSON.parse(window.localStorage.getItem('boozer:scout:excluded-keywords')!)).toMatchObject([{ keyword: 'spritz', scope: 'aperol' }])
    expect(excludedKeywords.get()).toHaveLength(1)
  })

  it('tells apart offers hidden by filters from no offers at all', async () => {
    excludedKeywords.set([{ id: 'aperol::0.7', scope: 'aperol', keyword: '0.7', addedAt: '2026-01-01' }])
    const user = userEvent.setup()
    const { streams } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])])

    expect(screen.getByText('All 1 offer is hidden')).toBeTruthy()
    expect(screen.queryByText('No matching offers')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Show excluded' }))
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])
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
      ]),
    ])

    const text = offerCards().map((card) => card.textContent).join('\n')
    expect(text).toContain('Stock unknown')
    expect(text).toContain('Estimated shelf price')
    expect(text).toContain('Stock not confirmed')
    expect(text).not.toMatch(/in stock at|available in/i)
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
    await searchFor(user, 'Aperol')
    await deliver(streams[0], [{ type: 'start', query: 'Aperol', sources: SOURCES }, ok('drinkas', [offer()])])
    unmount()

    mocks.params = new URLSearchParams({ q: 'Aperol' })
    render(<ScoutApp wishlist={[]} />)
    expect(cardTitles()).toEqual(['Aperol 0.7 l'])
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

  it('goes back through history only after arriving from inside Boozer', async () => {
    const user = userEvent.setup()
    controllableSearches()
    mocks.params = new URLSearchParams({ returnTo: '/purchases/p1/edit' })
    window.sessionStorage.setItem('boozer:scout:opened-in-app', '1')
    vi.spyOn(window.history, 'length', 'get').mockReturnValue(3)
    const { unmount } = render(<ScoutApp wishlist={[]} />)
    await user.click(screen.getByRole('button', { name: '← Back' }))
    expect(mocks.back).toHaveBeenCalledTimes(1)
    expect(window.sessionStorage.getItem('boozer:scout:opened-in-app')).toBeNull()
    unmount()

    render(<ScoutApp wishlist={[]} />)
    await user.click(screen.getByRole('button', { name: '← Back' }))
    expect(mocks.push).toHaveBeenCalledWith('/purchases/p1/edit')
    expect(mocks.back).toHaveBeenCalledTimes(1)
  })

  it('manages recent searches', async () => {
    recentSearches.set([{ query: 'Monin', searchedAt: '2026-01-01' }, { query: 'Disaronno', searchedAt: '2026-01-01' }])
    const user = userEvent.setup()
    const { fetchMock } = controllableSearches()
    render(<ScoutApp wishlist={[]} />)

    await user.click(screen.getByRole('button', { name: 'Remove Disaronno from recent searches' }))
    expect(recentSearches.get().map((entry) => entry.query)).toEqual(['Monin'])
    await user.click(screen.getByRole('button', { name: 'Monin' }))
    expect(fetchMock.mock.calls[0][0]).toBe('/api/scout/search?q=Monin')
  })
})
