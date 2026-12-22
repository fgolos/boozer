import { mkdtempSync, readFileSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FileCache } from '@/lib/scout/cache'
import type { SourceAdapter } from '@/lib/scout/sources/http'

type Row = Record<string, unknown>

// Sanitized real Pricelio responses captured from each market with an explicit `country` parameter.
const markets = JSON.parse(readFileSync(path.join(__dirname, 'fixtures', 'pricelio-markets.json'), 'utf8')) as Record<string, Row[]>

const row = (store_chain: string, overrides: Row = {}): Row => ({
  product_id: '00000000-0000-4000-8000-000000000000',
  name: 'Aperol 700 ml',
  image_url: null,
  pack_size_value: 700,
  pack_size_unit: 'ml',
  best_price: 15.99,
  best_source: 'FLYER',
  unitLabel: '\u20ac/L',
  store_chain,
  old_price: null,
  actual_price: null,
  updated_at: null,
  ...overrides,
})

const jsonFetch = (body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }))

// Fresh modules per test: the shared proxy agent is created once per module instance from the environment.
async function load() {
  vi.resetModules()
  const http = await import('@/lib/scout/sources/http')
  const { pricelio, extractPricelio } = await import('@/lib/scout/sources/pricelio')
  const service = await import('@/lib/scout/service')
  return { http, pricelio, extractPricelio, service }
}

beforeEach(() => {
  vi.stubEnv('SCOUT_SOCKS_USER', '')
  vi.stubEnv('SCOUT_SOCKS_PASS', '')
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Pricelio market validation', () => {
  const extract = async (items: Row[], query = 'aperol') => (await load()).extractPricelio(items as never, query)
  const rejection = async (items: Row[]) => {
    try {
      await extract(items)
    } catch (err) {
      return err as { name: string; kind: string; message: string }
    }
    throw new Error('Expected the response to be withheld')
  }
  const FOREIGN = /^Pricelio returned a non-Lithuanian catalogue/
  const UNVERIFIED = /^Pricelio catalogue could not be verified as Lithuanian/

  it('accepts real Lithuanian responses and keeps the existing extraction', async () => {
    const aperol = await extract(markets['LT:Aperol'])
    expect(aperol.listings).toBe(3)
    expect(aperol.offers.length).toBeGreaterThan(0)
    expect(aperol.offers.every((o) => ['maxima', 'rimi', 'iki'].includes(o.storeId))).toBe(true)
  })

  it('accepts Lithuanian rows without unit labels and with euro per-kilogram labels', async () => {
    const martini = markets['LT:Martini']
    expect(martini.map((r) => r.unitLabel)).toEqual(expect.arrayContaining([null, '\u20ac/kg']))
    const { offers } = await extract(martini, 'martini')
    expect(offers).toHaveLength(martini.length)
    // Lidl alone is no market evidence, but Lidl rows in an attested response are kept.
    expect(offers.some((o) => o.storeName.includes('Lidl'))).toBe(true)
  })

  it('matches known chains after trimming, lowercasing and Unicode normalization', async () => {
    const decomposed = 'Aibe\u0307' // "Aibė" with a combining dot
    await expect(extract([row('  MAXIMA ')])).resolves.toMatchObject({ listings: 1 })
    await expect(extract([row(decomposed)])).resolves.toMatchObject({ listings: 1 })
  })

  it('keeps previously unknown chains once a known Lithuanian indicator attests the response', async () => {
    const { offers } = await extract([row('Maxima'), row('Naujas Tinklas', { best_price: 14.49 })])
    expect(offers.map((o) => o.storeName)).toEqual(expect.arrayContaining([expect.stringContaining('Naujas Tinklas')]))
    expect(offers).toHaveLength(2)
  })

  it('validates the market before the Rimi online exclusion filters rows', async () => {
    const { offers, listings } = await extract([row('Rimi', { best_source: 'ONLINE' }), row('Naujas Tinklas')])
    expect(listings).toBe(2)
    expect(offers.map((o) => o.storeName)).toEqual([expect.stringContaining('Naujas Tinklas')])
  })

  it('treats a genuine empty response as a successful empty result', async () => {
    await expect(extract([])).resolves.toEqual({ offers: [], listings: 0, unreadable: 0 })
  })

  it('withholds the Swedish Mathem and Coop catalogue as foreign', async () => {
    const err = await rejection(markets['SE:Monin'])
    expect(err).toMatchObject({ name: 'SourceError', kind: 'access' })
    expect(err.message).toMatch(FOREIGN)
    expect(err.message).toContain('kr')
  })

  it('withholds a Swedish Lidl-only response without currency evidence as unverifiable', async () => {
    const err = await rejection([row('Lidl', { unitLabel: null }), row('Lidl', { unitLabel: '' })])
    expect(err.kind).toBe('access')
    expect(err.message).toMatch(UNVERIFIED)
  })

  it('does not accept Latvian or Estonian chain suffixes as Lithuanian chains', async () => {
    for (const market of ['LV:Jameson', 'EE:Jameson']) {
      const err = await rejection(markets[market])
      expect(err.message).toMatch(FOREIGN)
    }
    expect((await rejection([row('Maxima LV')])).message).toMatch(FOREIGN)
  })

  it('withholds Polish non-euro and Greek euro catalogues', async () => {
    const polish = await rejection(markets['PL:Martini'])
    expect(polish.message).toMatch(FOREIGN)
    expect(polish.message).toContain('z\u0142')
    const greek = await rejection(markets['GR:Aperol'])
    expect(greek.message).toMatch(UNVERIFIED)
    expect(greek.message).toContain('Masoutis')
  })

  it('withholds a response containing only unknown chains', async () => {
    expect((await rejection([row('Naujas Tinklas'), row('Kitas Tinklas')])).message).toMatch(UNVERIFIED)
  })

  it('rejects a whole mixed response when any row shows non-euro currency', async () => {
    const err = await rejection([row('Maxima'), row('Iki'), row('Coop', { unitLabel: 'kr/L' })])
    expect(err.message).toMatch(FOREIGN)
  })

  it('keeps diagnostic messages bounded and free of prices', async () => {
    const many = Array.from({ length: 30 }, (_, i) => row(`Unknown Chain ${i} ${'x'.repeat(80)}`, { best_price: 1234.56 }))
    const err = await rejection(many)
    expect(err.message.length).toBeLessThanOrEqual(300)
    expect(err.message).not.toContain('1234')
    expect(err.message).toMatch(/, \+\d+ more\)$/)
    for (const market of ['SE:Monin', 'PL:Martini', 'GR:Aperol']) {
      const { message } = await rejection(markets[market])
      for (const r of markets[market]) expect(message).not.toContain(String(r.best_price))
    }
  })
})

describe('Pricelio requests', () => {
  it('requests the explicit Lithuanian market with a correctly encoded query', async () => {
    const fetchMock = jsonFetch(markets['LT:Aperol'])
    vi.stubGlobal('fetch', fetchMock)
    const { pricelio } = await load()
    const query = 'Aperol & \u0160altas #1?country=SE'

    await pricelio.search(query, AbortSignal.timeout(1_000))

    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]))
    expect(`${url.origin}${url.pathname}`).toBe('https://pricelio.app/api/search')
    expect(url.searchParams.get('q')).toBe(query)
    expect(url.searchParams.getAll('country')).toEqual(['LT'])
  })

  it('keeps proxy routing and the explicit market during the direct fallback', async () => {
    // A local "proxy" that drops every connection makes the SOCKS request fail.
    const sockets: net.Socket[] = []
    const server = net.createServer((socket) => {
      sockets.push(socket)
      socket.destroy()
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const { port } = server.address() as net.AddressInfo
      vi.stubEnv('SCOUT_SOCKS_USER', 'test-user')
      vi.stubEnv('SCOUT_SOCKS_PASS', 'test-pass')
      vi.stubEnv('SCOUT_SOCKS_HOST', `127.0.0.1:${port}`)
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const fetchMock = jsonFetch(markets['LT:Aperol'])
      vi.stubGlobal('fetch', fetchMock)
      const { http, pricelio } = await load()
      const records: import('@/lib/scout/sources/http').RequestRecord[] = []

      const result = await http.withRequestLog(records, () => pricelio.search('aperol', AbortSignal.timeout(5_000)))

      expect(sockets.length).toBeGreaterThan(0)
      expect(records.map((r) => r.via)).toEqual(['proxy', 'direct'])
      for (const r of records) expect(new URL(r.url).searchParams.getAll('country')).toEqual(['LT'])
      expect(new URL(String((fetchMock.mock.calls[0] as unknown[])[0])).searchParams.get('country')).toBe('LT')
      expect(result).toMatchObject({ warning: expect.stringMatching(/^Residential proxy failed/) })
    } finally {
      await new Promise((resolve) => server.close(resolve))
    }
  })
})

describe('Pricelio market rejection in the search service', () => {
  let cache: FileCache
  beforeEach(() => {
    cache = new FileCache(mkdtempSync(path.join(os.tmpdir(), 'scout-pricelio-')))
  })
  afterEach(() => cache.clear())

  it('returns an uncached access error, then recovers on the next valid response', async () => {
    const { pricelio, service } = await load()
    const opts = { cache, ttlMs: 60_000 }

    vi.stubGlobal('fetch', jsonFetch(markets['SE:Monin']))
    const rejected = await service.searchSource(pricelio, 'Monin', opts)
    expect(rejected).toMatchObject({ status: 'error', errorKind: 'access', offers: [], cached: false })
    expect(rejected.error).toMatch(/non-Lithuanian catalogue/)

    vi.stubGlobal('fetch', jsonFetch(markets['LT:Aperol']))
    const recovered = await service.searchSource(pricelio, 'Monin', opts)
    expect(recovered).toMatchObject({ status: 'ok', cached: false })
    expect(recovered.offers.length).toBeGreaterThan(0)

    const reused = await service.searchSource(pricelio, 'Monin', opts)
    expect(reused).toMatchObject({ status: 'ok', cached: true, offers: recovered.offers })
    expect(await cache.get('v2:pricelio:monin', 60_000)).not.toBeNull()
    expect(await cache.get('v1:pricelio:monin', 60_000)).toBeNull()
  })

  it('lets every other source complete normally', async () => {
    const { pricelio, service } = await load()
    vi.stubGlobal('fetch', jsonFetch(markets['GR:Aperol']))
    const other: SourceAdapter = {
      id: 'drinkas',
      name: 'drinkas',
      search: async () => [
        {
          storeId: 'drinkas',
          storeName: 'Drinkas',
          sourceId: 'drinkas',
          title: 'Aperol 0.7 l',
          url: 'https://example.test/aperol',
          urlKind: 'product',
          imageUrl: null,
          price: 15,
          regularPrice: null,
          volumeL: 0.7,
          packCount: 1,
          abv: 11,
          inStock: true,
          stockEvidence: 'reported',
          channel: 'online',
          updatedAt: null,
          shelfPriceEstimateEligible: false,
        },
      ],
    }

    const result = await service.searchScout({ query: 'Aperol' }, {}, { sources: [pricelio, other], cache, ttlMs: 60_000 })

    expect(result.sources.find((s) => s.sourceId === 'pricelio')).toMatchObject({ status: 'error', errorKind: 'access' })
    expect(result.sources.find((s) => s.sourceId === 'pricelio')?.error).toMatch(/could not be verified as Lithuanian/)
    expect(result.sources.find((s) => s.sourceId === 'drinkas')).toMatchObject({ status: 'ok', offers: [expect.anything()] })
    expect(result.ranked.exact.map((o) => o.sourceId)).toEqual(['drinkas'])
  })
})
