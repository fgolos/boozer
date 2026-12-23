import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FileCache } from '@/lib/scout/cache'
import { parseScoutSearchParams, ScoutRequestError, searchScout } from '@/lib/scout/service'
import type { SourceAdapter } from '@/lib/scout/sources'
import type { Offer } from '@/lib/scout/types'

const params = (query: string) => parseScoutSearchParams(new URLSearchParams(query))

describe('parseScoutSearchParams', () => {
  it('trims and caps the query and only refreshes on refresh=1', () => {
    expect(params(`q=${encodeURIComponent('  Aperol  ')}`)).toEqual({ query: 'Aperol', refresh: false })
    expect(params(`q=${'a'.repeat(150)}&refresh=1`)).toEqual({ query: 'a'.repeat(100), refresh: true })
    expect(params('q=Aperol&refresh=true').refresh).toBe(false)
  })

  it('accepts comma-separated or repeated source IDs once each', () => {
    expect(params('q=Aperol&sources=vynomeka,%20amberdrinks&sources=vynomeka').sourceIds).toEqual(['vynomeka', 'amberdrinks'])
    expect(params('q=Aperol&sources=').sourceIds).toBeUndefined()
  })

  it('rejects short queries and unknown sources', () => {
    expect(() => params('q=a')).toThrow(new ScoutRequestError('Query must be at least 2 characters'))
    expect(() => params('q=Aperol&sources=vynoteka')).toThrow(new ScoutRequestError('Unknown source: vynoteka'))
  })
})

describe('searchScout', () => {
  const offer = (sourceId: string, volumeL: number, price: number): Offer => ({
    storeId: sourceId,
    storeName: sourceId,
    sourceId,
    title: `Aperol ${volumeL} l`,
    url: `https://example.test/${sourceId}/${volumeL}`,
    urlKind: 'product',
    imageUrl: null,
    price,
    regularPrice: null,
    volumeL,
    packCount: 1,
    abv: 11,
    inStock: true,
    stockEvidence: 'reported',
    channel: 'online',
    updatedAt: null,
    shelfPriceEstimateEligible: false,
  })
  const adapter = (id: string, search: SourceAdapter['search']): SourceAdapter => ({ id, name: id, search })

  let cache: FileCache
  beforeEach(() => {
    cache = new FileCache(mkdtempSync(path.join(os.tmpdir(), 'scout-service-')))
  })
  afterEach(() => cache.clear())

  it('collects every source and ranks offers, applying only an explicit size filter', async () => {
    const sources = [
      adapter('drinkas', async () => [offer('drinkas', 1, 24), offer('drinkas', 0.7, 15)]),
      adapter('gerimas', async () => [offer('gerimas', 0.7, 16)]),
      adapter('rimi', () => Promise.reject(new Error('HTTP 503'))),
    ]
    const deps = { sources, cache, ttlMs: 60_000 }

    const all = await searchScout({ query: 'Aperol 0.7l' }, {}, deps)
    expect(all.sources.map((s) => [s.sourceId, s.status, s.errorKind])).toEqual(
      expect.arrayContaining([['drinkas', 'ok', undefined], ['gerimas', 'ok', undefined], ['rimi', 'error', 'http']]),
    )
    expect(all.ranked.exact.map((o) => o.volumeL).sort()).toEqual([0.7, 0.7, 1])
    expect(all.ranked.sizes).toEqual([0.7, 1])

    const litre = await searchScout({ query: 'Aperol 0.7l' }, { sizeFilter: [1] }, deps)
    expect(litre.ranked.exact.map((o) => [o.sourceId, o.volumeL])).toEqual([['drinkas', 1]])
    expect(litre.sources.find((s) => s.sourceId === 'drinkas')?.cached).toBe(true)
  })
})

describe('module isolation', () => {
  const root = path.resolve(__dirname, '../..')
  const files = (dir: string): string[] =>
    readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
      const relative = path.join(dir, entry.name)
      if (entry.isDirectory()) return files(relative)
      return /\.tsx?$/.test(entry.name) ? [relative.split(path.sep).join('/')] : []
    })
  const imports = (file: string) => [...readFileSync(path.join(root, file), 'utf8').matchAll(/from ['"]([^'"]+)['"]/g)].map((m) => m[1])

  it('keeps the Scout engine independent of Boozer persistence, auth, React and Next.js', () => {
    const allowed = (specifier: string) =>
      specifier.startsWith('.') || specifier.startsWith('node:') || ['cheerio', 'domhandler', 'socks-proxy-agent'].includes(specifier)
    for (const file of files('lib/scout')) {
      expect(imports(file).filter((specifier) => !allowed(specifier)), file).toEqual([])
    }
  })

  // Client-safe modules without network, cache or parser dependencies, shared with the PWA.
  const PURE = ['match', 'normalize', 'scoring', 'stores', 'fulfilment', 'order-cost', 'types']
  const scoutModule = (specifier: string) => specifier.match(/^@\/lib\/scout\/([^/]+)$/)?.[1] ?? (specifier === '@/lib/scout' ? 'index' : null)

  it('keeps the shared modules free of the networked search engine', () => {
    for (const name of PURE) {
      const relative = imports(`lib/scout/${name}.ts`).filter((specifier) => specifier.startsWith('.'))
      expect(relative.map((specifier) => specifier.replace(/^\.\//, '')).filter((dep) => !PURE.includes(dep)), name).toEqual([])
    }
  })

  it('runs searches only through the Scout search route and the read-only MCP tools; the PWA reuses only the shared modules', () => {
    const consumers = ['app', 'components', 'lib', 'proxy.ts']
      .flatMap((entry) => (entry.endsWith('.ts') ? [entry] : files(entry)))
      .filter((file) => !file.startsWith('lib/scout/'))
      .map((file) => ({ file, modules: imports(file).map(scoutModule).filter((name): name is string => name != null) }))
      .filter(({ modules }) => modules.length > 0)

    expect(consumers.filter(({ modules }) => modules.some((name) => !PURE.includes(name))).map(({ file }) => file))
      .toEqual(['app/api/scout/search/route.ts', 'lib/mcp/scout-tools.ts'])
    for (const { file } of consumers) {
      expect(file, 'Scout stays out of purchases, catalogue, stores and the MCP data tools').toMatch(/^(app\/api\/scout\/|app\/scout\/|lib\/scout-ui\/|lib\/actions\/scout\.ts$|lib\/mcp\/scout-tools\.ts$)/)
    }
  })
})
