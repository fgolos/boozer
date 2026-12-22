// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import type { Mock, MockInstance } from 'vitest'
import { GET } from '@/app/api/scout/search/route'
import { FileCache } from '@/lib/scout/cache'
import type * as Service from '@/lib/scout/service'
import type { SourceAdapter } from '@/lib/scout/sources'
import { SourceError } from '@/lib/scout/sources/http'
import type { Offer, SearchStreamEvent } from '@/lib/scout/types'

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
  profileQuery: vi.fn(),
  stream: vi.fn(),
}))

vi.mock('@/lib/neon/server', () => ({
  getUser: mocks.getUser,
  createClient: async () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: (column: string, value: string) => {
          mocks.profileQuery(table, column, value)
          return query
        },
        maybeSingle: mocks.maybeSingle,
      }
      return query
    },
  }),
}))

vi.mock('@/lib/scout/service', async (importOriginal) => ({
  ...(await importOriginal<typeof Service>()),
  streamScoutSearch: mocks.stream,
}))

const actual = await vi.importActual<typeof Service>('@/lib/scout/service')

const offer = (sourceId: string, title: string): Offer => ({
  storeId: sourceId,
  storeName: sourceId,
  sourceId,
  title,
  url: `https://example.test/${sourceId}`,
  urlKind: 'product',
  imageUrl: null,
  price: 20,
  regularPrice: null,
  volumeL: 0.7,
  packCount: 1,
  abv: 11,
  inStock: true,
  stockEvidence: 'reported',
  channel: 'online',
  updatedAt: null,
})

const adapter = (id: string, search: SourceAdapter['search'], extra: Partial<SourceAdapter> = {}): SourceAdapter => ({
  id,
  name: id,
  search,
  ...extra,
})

const request = (query: string) => new Request(`https://boozer.test/api/scout/search?${query}`)

async function readEvents(response: Response): Promise<SearchStreamEvent[]> {
  return (await response.text()).trim().split('\n').map((line) => JSON.parse(line) as SearchStreamEvent)
}

let cache: FileCache
let fetchMock: Mock
let httpsRequest: MockInstance
// The service's default cache is a module singleton, so it gets one throwaway directory for the whole file.
const defaultCacheDir = mkdtempSync(path.join(os.tmpdir(), 'scout-route-default-'))

beforeEach(() => {
  vi.resetAllMocks()
  cache = new FileCache(mkdtempSync(path.join(os.tmpdir(), 'scout-route-')))
  vi.stubEnv('SCOUT_CACHE_DIR', defaultCacheDir)
  fetchMock = vi.fn().mockRejectedValue(new Error('unexpected retailer request'))
  vi.stubGlobal('fetch', fetchMock)
  httpsRequest = vi.spyOn(https, 'request').mockImplementation(() => {
    throw new Error('unexpected retailer request')
  })
  mocks.getUser.mockResolvedValue({ id: 'owner-id' })
  mocks.maybeSingle.mockResolvedValue({ data: { id: 'owner-id' }, error: null })
  // Unless a test supplies fake sources, the real registry runs, so any leaked search would hit the stubs above.
  mocks.stream.mockImplementation((search: Service.ScoutSearchRequest) => actual.streamScoutSearch(search))
})

afterEach(async () => {
  httpsRequest.mockRestore()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  await cache.clear()
})

afterAll(() => rmSync(defaultCacheDir, { recursive: true, force: true }))

describe('GET /api/scout/search authorization', () => {
  it.each([
    ['no session', () => mocks.getUser.mockResolvedValue(null), 401, 'Not authenticated'],
    ['a signed-in user without the owner profile', () => mocks.maybeSingle.mockResolvedValue({ data: null, error: null }), 403, 'Forbidden'],
    ['a failed owner check', () => mocks.maybeSingle.mockResolvedValue({ data: null, error: { message: 'down' } }), 500, 'Unable to verify access'],
  ])('rejects %s without searching, reading the cache or contacting a retailer', async (_case, arrange, status, error) => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    arrange()
    const response = await GET(request('q=Aperol&refresh=1'))
    expect(response.status).toBe(status)
    expect(await response.json()).toEqual({ error })
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(mocks.stream).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(httpsRequest).not.toHaveBeenCalled()
  })

  it('checks the profile of the signed-in user', async () => {
    mocks.stream.mockImplementation((search: Service.ScoutSearchRequest) =>
      actual.streamScoutSearch(search, { sources: [adapter('rimi', async () => [])], cache, ttlMs: 60_000 }),
    )
    await (await GET(request('q=Aperol'))).text()
    expect(mocks.profileQuery).toHaveBeenCalledWith('profiles', 'id', 'owner-id')
  })

  it.each([
    ['q=A', 'Query must be at least 2 characters'],
    ['q=%20%20', 'Query must be at least 2 characters'],
    ['q=Aperol&sources=rimi,unknown', 'Unknown source: unknown'],
  ])('rejects the invalid request %s before searching', async (query, error) => {
    const response = await GET(request(query))
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error })
    expect(mocks.stream).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('GET /api/scout/search streaming', () => {
  it('streams progressive NDJSON with partial results when sources fail, time out or are blocked', async () => {
    let releaseSlow!: () => void
    const sources = [
      adapter('pricelio', async () => ({ offers: [offer('pricelio', 'Aperol 0.7 l')] })),
      adapter('rimi', async () => ({ offers: [] })),
      adapter('drinkas', () => Promise.reject(new SourceError('access', 'HTTP 403', 403))),
      adapter('gerimas', (_q, signal) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(signal.reason))), {
        timeoutMs: 20,
      }),
      adapter('anereta', () => new Promise((resolve) => (releaseSlow = () => resolve([offer('anereta', 'Aperol 1 l')])))),
    ]
    mocks.stream.mockImplementation((search: Service.ScoutSearchRequest) => actual.streamScoutSearch(search, { sources, cache, ttlMs: 60_000 }))

    const response = await GET(request('q=Aperol%200.7l'))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/x-ndjson; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe('private, no-store, no-cache, must-revalidate, max-age=0')

    // Events for finished sources arrive while the slow source is still running.
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    let text = ''
    while (text.split('\n').length - 1 < 5) text += (await reader.read()).value
    const early = text.trim().split('\n').map((line) => JSON.parse(line) as SearchStreamEvent)
    expect(early[0]).toEqual({
      type: 'start',
      query: 'Aperol 0.7l',
      sources: sources.map((source) => ({ id: source.id, name: source.name })),
    })
    expect(early.slice(1).map((event) => event.type === 'source' && event.sourceId).sort()).toEqual(['drinkas', 'gerimas', 'pricelio', 'rimi'])

    releaseSlow()
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) text += chunk.value
    const events = text.trim().split('\n').map((line) => JSON.parse(line) as SearchStreamEvent)
    expect(events.at(-1)).toEqual({ type: 'done' })
    const results = Object.fromEntries(events.flatMap((event) => (event.type === 'source' ? [[event.sourceId, event]] : [])))
    expect(results.pricelio).toMatchObject({ status: 'ok', offers: [{ title: 'Aperol 0.7 l' }], cached: false })
    expect(results.rimi).toMatchObject({ status: 'ok', offers: [], cached: false })
    expect(results.rimi.warning).toBeUndefined()
    expect(results.drinkas).toMatchObject({ status: 'error', errorKind: 'access', error: 'HTTP 403', offers: [] })
    expect(results.gerimas).toMatchObject({ status: 'error', errorKind: 'timeout', error: 'Timed out', offers: [] })
    expect(results.anereta).toMatchObject({ status: 'ok', offers: [{ title: 'Aperol 1 l' }] })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('serves cached results, keeps their warnings and bypasses them with refresh=1', async () => {
    const warning = '1 of 3 listings could not be read (missing title or price)'
    const search = vi.fn().mockResolvedValue({ offers: [offer('rimi', 'Aperol 0.7 l')], warning })
    const sources = [adapter('rimi', search)]
    mocks.stream.mockImplementation((s: Service.ScoutSearchRequest) => actual.streamScoutSearch(s, { sources, cache, ttlMs: 60_000 }))

    const sourceEvent = async (query: string) => (await readEvents(await GET(request(query)))).find((event) => event.type === 'source')
    expect(await sourceEvent('q=Aperol')).toMatchObject({ cached: false, warning })
    expect(await sourceEvent('q=%20aperol%20')).toMatchObject({ cached: true, warning })
    expect(search).toHaveBeenCalledTimes(1)
    expect(await sourceEvent('q=Aperol&refresh=1')).toMatchObject({ cached: false, warning })
    expect(search).toHaveBeenCalledTimes(2)
  })

  it('searches only the requested sources, sending the query without its size', async () => {
    const rimi = vi.fn().mockResolvedValue([])
    const drinkas = vi.fn().mockResolvedValue([])
    const gerimas = vi.fn().mockResolvedValue([])
    const sources = [adapter('rimi', rimi), adapter('drinkas', drinkas), adapter('gerimas', gerimas)]
    mocks.stream.mockImplementation((s: Service.ScoutSearchRequest) => actual.streamScoutSearch(s, { sources, cache, ttlMs: 60_000 }))

    const events = await readEvents(await GET(request('q=Aperol%201L&sources=gerimas&sources=rimi,gerimas')))
    expect(events[0]).toMatchObject({ type: 'start', sources: [{ id: 'rimi' }, { id: 'gerimas' }] })
    expect(rimi).toHaveBeenCalledWith('Aperol', expect.any(AbortSignal))
    expect(gerimas).toHaveBeenCalledTimes(1)
    expect(drinkas).not.toHaveBeenCalled()
  })
})
