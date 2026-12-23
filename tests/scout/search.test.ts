import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { FileCache } from '@/lib/scout/cache'
import { searchAll, searchSource } from '@/lib/scout/service'
import type { SourceAdapter } from '@/lib/scout/sources'
import { SourceError } from '@/lib/scout/sources/http'
import { smartakcija } from '@/lib/scout/sources/smartakcija'
import type { Offer } from '@/lib/scout/types'

const adapter = (id: string, impl: SourceAdapter['search']): SourceAdapter => ({ id, name: id, search: impl })

describe('searchSource', () => {
  let cache: FileCache
  beforeEach(() => {
    cache = new FileCache(mkdtempSync(path.join(os.tmpdir(), 'scout-test-')))
  })
  afterEach(() => cache.clear())

  it('caches results and serves them until refresh', async () => {
    const search = vi.fn().mockResolvedValue([])
    const src = adapter('a', search)
    const first = await searchSource(src, 'Campari', { cache, ttlMs: 60_000 })
    const second = await searchSource(src, ' campari ', { cache, ttlMs: 60_000 })
    expect(first.cached).toBe(false)
    expect(second.cached).toBe(true)
    expect(search).toHaveBeenCalledTimes(1)
    await searchSource(src, 'campari', { cache, ttlMs: 60_000, refresh: true })
    expect(search).toHaveBeenCalledTimes(2)
  })

  it('uses a source-specific cache version when offer semantics change', async () => {
    const search = vi.fn().mockResolvedValue([])
    const src = adapter('balticxl', search)
    await searchSource({ ...src, cacheVersion: 1 }, 'Campari', { cache, ttlMs: 60_000 })
    const updated = await searchSource({ ...src, cacheVersion: 2 }, 'Campari', { cache, ttlMs: 60_000 })
    expect(updated.cached).toBe(false)
    expect(search).toHaveBeenCalledTimes(2)
    expect((await searchSource({ ...src, cacheVersion: 2 }, 'Campari', { cache, ttlMs: 60_000 })).cached).toBe(true)
    expect(search).toHaveBeenCalledTimes(2)
  })

  it('revalidates cached SmartAkcija observations and expires invalid promotions', async () => {
    const freshOffer: Offer = {
      storeId: 'vynoteka', storeName: 'Vynoteka', sourceId: 'smartakcija', title: 'Campari 1L',
      url: 'https://vynoteka.lt/campari', imageUrl: null, price: 20, regularPrice: null, volumeL: 1,
      packCount: 1, abv: 25, inStock: true, stockEvidence: 'reported', channel: 'online',
      updatedAt: new Date().toISOString(), promotional: false,
    }
    const staleOffer = {
      ...freshOffer,
      title: 'Aperol 700 ml',
      updatedAt: new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString(),
    }
    const expiredPromotion = {
      ...freshOffer,
      title: 'Jameson 700 ml',
      promotional: true,
      validUntil: new Date(Date.now() - 1).toISOString(),
    }
    await cache.set(`v${smartakcija.cacheVersion}:smartakcija:campari`, [freshOffer, staleOffer, expiredPromotion])

    const result = await searchSource(smartakcija, 'Campari', { cache, ttlMs: 12 * 60 * 60 * 1000 })

    expect(result).toMatchObject({ status: 'ok', cached: true, offers: [freshOffer] })
  })

  it('reports errors and timeouts without throwing', async () => {
    const failing = await searchSource(adapter('b', () => Promise.reject(new Error('HTTP 403'))), 'x', { cache, ttlMs: 1 })
    expect(failing).toMatchObject({ status: 'error', error: 'HTTP 403', errorKind: 'access' })
    const slow = adapter('c', (_q, signal) => new Promise((_r, reject) => signal.addEventListener('abort', () => reject(signal.reason))))
    expect(await searchSource(slow, 'x', { cache, ttlMs: 1, timeoutMs: 20 })).toMatchObject({
      status: 'error',
      error: 'Timed out',
      errorKind: 'timeout',
    })
    const blocked = adapter('b2', () => Promise.reject(new SourceError('access', 'Blocked by bot protection (Anubis human-verification page)')))
    expect(await searchSource(blocked, 'x', { cache, ttlMs: 1 })).toMatchObject({ status: 'error', errorKind: 'access' })
    const broken = adapter('b3', () => Promise.reject(new SourceError('structure', 'Search page not recognised')))
    expect(await searchSource(broken, 'x', { cache, ttlMs: 1 })).toMatchObject({ status: 'error', errorKind: 'structure' })
  })

  it('caches a genuine empty result without a warning or error kind', async () => {
    const search = vi.fn().mockResolvedValue({ offers: [] })
    const src = adapter('empty', search)
    const first = await searchSource(src, 'nonexistent', { cache, ttlMs: 60_000 })
    expect(first).toMatchObject({ status: 'ok', offers: [], cached: false })
    expect(first.warning).toBeUndefined()
    expect(first.errorKind).toBeUndefined()
    expect(await searchSource(src, 'nonexistent', { cache, ttlMs: 60_000 })).toMatchObject({ status: 'ok', offers: [], cached: true })
    expect(search).toHaveBeenCalledTimes(1)
  })

  it('carries a warning through for degraded-but-ok results (e.g. a proxy fallback)', async () => {
    const src = adapter('d', () => Promise.resolve({ offers: [], warning: 'used a direct connection instead' }))
    const result = await searchSource(src, 'x', { cache, ttlMs: 60_000 })
    expect(result).toMatchObject({ status: 'ok', warning: 'used a direct connection instead' })
  })

  it('keeps warnings on cache hits for degraded results', async () => {
    const warning = '1 of 3 listings could not be read (missing title or price)'
    const src = adapter('e', vi.fn().mockResolvedValue({ offers: [{ title: 'Aperol 1L' } as Offer], warning }))
    await searchSource(src, 'aperol', { cache, ttlMs: 60_000 })
    expect(await searchSource(src, 'aperol', { cache, ttlMs: 60_000 })).toMatchObject({ cached: true, warning })
  })

  it('does not cache a suspicious empty result as a trustworthy "no results"', async () => {
    const search = vi.fn().mockResolvedValue({ offers: [], warning: '3 of 3 listings could not be read (missing title or price)' })
    const src = adapter('f', search)
    await searchSource(src, 'aperol', { cache, ttlMs: 60_000 })
    const second = await searchSource(src, 'aperol', { cache, ttlMs: 60_000 })
    expect(second).toMatchObject({ cached: false, offers: [], warning: expect.stringContaining('could not be read') })
    expect(search).toHaveBeenCalledTimes(2)
  })

  it('does not cache failed searches', async () => {
    const search = vi.fn().mockRejectedValue(new Error('Blocked by bot protection (Anubis human-verification page)'))
    const src = adapter('g', search)
    await searchSource(src, 'stoli', { cache, ttlMs: 60_000 })
    await searchSource(src, 'stoli', { cache, ttlMs: 60_000 })
    expect(search).toHaveBeenCalledTimes(2)
  })

  it('yields results in completion order', async () => {
    const delayed = (id: string, ms: number) => adapter(id, () => new Promise((r) => setTimeout(() => r([]), ms)))
    const order: string[] = []
    for await (const r of searchAll([delayed('slow', 40), delayed('fast', 5)], 'q', { cache, ttlMs: 1 })) order.push(r.sourceId)
    expect(order).toEqual(['fast', 'slow'])
  })
})
