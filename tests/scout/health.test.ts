import { mkdtempSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import catalogue from './live/canaries.json'
import { validateCatalogue, type ControlDefinition } from '@/lib/scout/health/catalogue'
import { classifyError, evaluateControl, normalizeProductUrl } from '@/lib/scout/health/evaluate'
import { writeHealthReport } from '@/lib/scout/health/report'
import { exitCodeFor, runHealthCheck, UnknownSourceError, type HealthCheckOptions } from '@/lib/scout/health/run'
import { responseExcerpt, sanitizeText, sanitizeUrl } from '@/lib/scout/health/sanitize'
import { SOURCE_PROFILES, type HealthCandidate } from '@/lib/scout/health/sources'
import { SOURCES } from '@/lib/scout/sources'
import { extractAmberdrinks } from '@/lib/scout/sources/amberdrinks'
import { extractBalticXl } from '@/lib/scout/sources/balticxl'
import { extractDrinkas } from '@/lib/scout/sources/drinkas'
import { SourceError, extractionPayload, type SearchPayload, type SourceAdapter } from '@/lib/scout/sources/http'
import type { Offer } from '@/lib/scout/types'
import { editCard, fixture } from './fixture-edit'

const ids = SOURCES.map((s) => s.id)

const control = (overrides: Partial<ControlDefinition> = {}): ControlDefinition => ({
  id: 't.1',
  sourceId: 'balticxl',
  query: 'Aperol',
  expectedProduct: 'Aperol 11%',
  nameTokens: ['aperol'],
  volumeMl: 1000,
  referenceUrl: 'https://www.balticxl.lt/aperol',
  approvedBy: 'owner',
  confirmedAt: '2026-12-22',
  ...overrides,
})

const offer = (overrides: Partial<Offer> = {}): Offer => ({
  storeId: 'balticxl',
  storeName: 'Baltic XL',
  sourceId: 'balticxl',
  title: 'Aperityvas-Aperol 11% 1L',
  url: 'https://www.balticxl.lt/aperol',
  urlKind: 'product',
  imageUrl: null,
  price: 17.99,
  regularPrice: null,
  volumeL: 1,
  packCount: 1,
  abv: 11,
  inStock: true,
  stockEvidence: 'reported',
  channel: 'offline',
  updatedAt: null,
  ...overrides,
})

const adapter = (id: string, search: SourceAdapter['search']): SourceAdapter => ({ id, name: id, search })

/** A three-control Baltic XL catalogue whose only source is served by `search`. */
function balticRun(search: SourceAdapter['search'], extra: Partial<HealthCheckOptions> = {}) {
  const controls = [
    control(),
    control({ id: 't.2', query: 'Jameson', expectedProduct: 'Jameson', nameTokens: ['jameson'], volumeMl: 700, referenceUrl: 'https://www.balticxl.lt/jameson-1' }),
    control({ id: 't.3', query: 'Baileys', expectedProduct: 'Baileys', nameTokens: ['baileys'], volumeMl: 700, referenceUrl: 'https://www.balticxl.lt/baileys-original-irish-cream-1' }),
  ]
  return runHealthCheck({
    catalogue: { version: 1, requiredControlsPerSource: 3, controls },
    sources: [adapter('balticxl', search)],
    queryGapMs: 0,
    ...extra,
  })
}

const allFound: SourceAdapter['search'] = async (query) =>
  ({
    aperol: [offer()],
    jameson: [offer({ title: 'Viskis-Jameson 40% 0.7L', url: 'https://www.balticxl.lt/jameson-1', volumeL: 0.7 })],
    baileys: [offer({ title: 'Likeris-Baileys Original Irish Cream 17% 0.7L', url: 'https://www.balticxl.lt/baileys-original-irish-cream-1', volumeL: 0.7 })],
  })[query.toLowerCase()] ?? []

const reportDirs: string[] = []
const reportDir = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'scout-health-'))
  reportDirs.push(dir)
  return dir
}
const readReport = (dir: string, file: string) => readFileSync(path.join(dir, file), 'utf8')

afterEach(() => {
  for (const dir of reportDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('approved control catalogue', () => {
  it('covers every registered source with three approved controls', () => {
    const result = validateCatalogue(catalogue, ids)
    expect(result.issues).toEqual([])
    expect(result.controls).toHaveLength(36)
    expect(result.coverage.every((c) => c.approved === 3)).toBe(true)
    expect(new Set(catalogue.controls.map((c) => c.sourceId))).toEqual(new Set(ids))
    expect(Object.keys(SOURCE_PROFILES).sort()).toEqual([...ids].sort())
  })

  it('reports missing, unapproved, malformed, duplicate and unregistered controls as incomplete coverage', () => {
    const controls = catalogue.controls.filter((c) => c.id !== '9.3').map((c) => ({ ...c }))
    controls.find((c) => c.id === '9.2')!.approvedBy = 'agent'
    controls.find((c) => c.id === '1.1')!.referenceUrl = 'https://pricelio.app/lt/search?q=aperol'
    controls.push({ ...controls[0] }, { ...controls[0], id: 'x.1', sourceId: 'unknownshop' })
    const result = validateCatalogue({ ...catalogue, controls }, ids)
    const messages = result.issues.map((i) => i.message).join('\n')
    expect(messages).toContain('Control 9.2 is not owner-approved')
    expect(messages).toContain('Pricelio referenceUrl must contain a product UUID')
    expect(messages).toContain('Duplicate control id 1.1')
    expect(messages).toContain('unregistered source "unknownshop"')
    expect(messages).toContain('balticxl has 1/3 approved controls (incomplete coverage)')
    expect(messages).toContain('pricelio has 2/3 approved controls (incomplete coverage)')
    expect(result.controls).toHaveLength(33)
  })

  it('rejects a second control for the same reference product within a source', () => {
    const controls = catalogue.controls.map((c) => ({ ...c }))
    const aperol = controls.find((c) => c.id === '9.1')!
    // Same Baltic XL product behind harmless URL differences.
    controls.find((c) => c.id === '9.3')!.referenceUrl = `${aperol.referenceUrl.replace('https://www.', 'http://')}/?utm_source=x`
    // Same Pricelio product UUID under a different slug.
    const pricelio = controls.find((c) => c.id === '1.1')!
    controls.find((c) => c.id === '1.2')!.referenceUrl = pricelio.referenceUrl.replace(/\/product\//, '/other-slug/product/')
    const result = validateCatalogue({ ...catalogue, controls }, ids)
    const messages = result.issues.map((i) => i.message)
    expect(messages).toContain('Control 9.3 references the same product as control 9.1 in balticxl; it does not count towards coverage')
    expect(messages).toContain('Control 1.2 references the same product as control 1.1 in pricelio; it does not count towards coverage')
    expect(messages).toContain('balticxl has 2/3 approved controls (incomplete coverage)')
    expect(messages).toContain('pricelio has 2/3 approved controls (incomplete coverage)')
    expect(result.controls).toHaveLength(34)
  })

  it('allows the same reference product in different sources', () => {
    const shared = 'https://www.example.lt/aperol-1l'
    const controls = ['balticxl', 'drinkas'].flatMap((sourceId) =>
      ['1', '2', '3'].map((n) => control({ id: `${sourceId}.${n}`, sourceId, referenceUrl: n === '1' ? shared : `https://www.example.lt/${sourceId}-${n}` })),
    )
    const result = validateCatalogue({ version: 1, requiredControlsPerSource: 3, controls }, ['balticxl', 'drinkas'])
    expect(result.issues).toEqual([])
    expect(result.controls).toHaveLength(6)
  })
})

describe('product name validation', () => {
  const approved = (id: string) => catalogue.controls.find((c) => c.id === id) as ControlDefinition
  /** A listing that carries the control's exact reference identity for its source. */
  const identified = (c: ControlDefinition, title: string): HealthCandidate => ({
    title,
    url: c.sourceId === 'pricelio' ? 'https://www.barbora.lt/paieska?q=x' : c.sourceId === 'smartakcija' ? 'https://www.iki.lt/produktas' : c.referenceUrl,
    urlKind: c.sourceId === 'pricelio' ? 'search' : 'product',
    price: 12.5,
    volumeL: c.volumeMl / 1000,
    packCount: 1,
    inStock: true,
    stockEvidence: 'reported',
    storeName: c.sourceId,
    sourceProductId: c.sourceId === 'pricelio' ? /product\/([0-9a-f-]{36})/.exec(c.referenceUrl)![1] : undefined,
    provenanceUrl: c.sourceId === 'smartakcija' ? c.referenceUrl : undefined,
    served: true,
  })
  const evaluate = (c: ControlDefinition, title: string) =>
    evaluateControl(SOURCE_PROFILES[c.sourceId], c, { result: { offers: [], candidates: [identified(c, title)] } })

  it('fails a reference-identity match whose title names a different product', async () => {
    const report = await balticRun(async (q, s) => (q === 'Aperol' ? [offer({ title: 'Jameson', price: 20 })] : allFound(q, s)))
    const aperol = report.sources[0].controls[0].evaluation
    expect(aperol.outcome).toBe('FAIL')
    expect(aperol.reasons).toEqual(['product name mismatch: reference identity matched but title "Jameson" lacks expected name token(s) "aperol" (expected Aperol 11%)'])
    expect(report.status).toBe('FAIL')

    const approvedAperol = evaluate(approved('9.1'), 'Jameson')
    expect(approvedAperol.outcome).toBe('FAIL')
    expect(approvedAperol.reasons[0]).toContain('product name mismatch')
  })

  it('fails a reference-identity match for the wrong variant of the right brand', () => {
    const dry = evaluate(approved('1.3'), 'Vermutas MARTINI BIANCO, 1 l')
    expect(dry.outcome).toBe('FAIL')
    expect(dry.reasons[0]).toContain('lacks expected name token(s) "dry"')
    expect(evaluate(approved('5.3'), 'Degtinė Absolut Vodka Citron').reasons[0]).toContain('"elyx"')
    expect(evaluate(approved('8.3'), 'TANQUERAY London Dry 0.7L gin').outcome).toBe('FAIL')
    expect(evaluate(approved('12.3'), 'Tyrė Monin pasiflorų 0,7 l').reasons[0]).toContain('"sirupas"')
  })

  // Titles returned by the production adapters during the 2026-12-22 live run.
  const LIVE_TITLES: Record<string, string> = {
    '1.1': 'Kartaus skonio spiritinis gėrimas APEROL, 0,7 l, 700 ml',
    '1.2': 'Airiškas viskis JAMESON 40%, 1 l',
    '1.3': 'Vermutas MARTINI DRY, 1 l, 1 l',
    '2.1': 'Kartaus sk.spirit.gėr.APEROL, 11 %, 0,7 l',
    '2.2': 'Viskis JAMESON, 40 %, 0,7 l',
    '2.3': 'Putojantis saldus vynas MARTINI ASTI, 0,75l',
    '3.1': 'Aperol Aperitivo 11% Vol. 0,7l',
    '3.2': 'Jameson Triple Distilled Irish Whiskey 40% Vol. 0,7l',
    '3.3': 'Campari Bitter 25% Vol. 1l',
    '4.1': 'APEROL 1L (11%)',
    '4.2': 'Jameson 0,7L 40%',
    '4.3': 'MARTINI Bianco 1l (15%)',
    '5.1': 'Spiritinis gėrimas Aperol 1L',
    '5.2': 'Likeris Baileys Irish Cream Liqueur',
    '5.3': 'Degtinė Absolut Vodka ELYX',
    '6.1': 'APEROL',
    '6.2': 'BOTTER Prosecco Asolo DOCG',
    '6.3': 'CONTE CAMILLO Espresso Martini',
    '7.1': 'APEROL Aperitivo 1,0l',
    '7.2': 'ABSOLUT Vodka 0,7l',
    '7.3': 'MARTINI Extra Dry 1,0l',
    '8.1': 'BAILEYS Original Irish Cream 0.7L liqueur',
    '8.2': 'SMIRNOFF No. 21 Premium 0.5L vodka',
    '8.3': 'TANQUERAY No. Ten 0.7L gin',
    '9.1': 'Aperityvas-Aperol 11% 1L',
    '9.2': 'Viskis-Jameson 40% 0.7L',
    '9.3': 'Likeris-Baileys Original Irish Cream 17% 0.7L',
    '11.1': 'Kartaus skonio spiritinis gėrimas APEROL, 0,7 l, 700 ml',
    '11.2': 'Gazuotas gėrimas SCHWEPPES TONIC, 1.5 l',
    '11.3': 'Gazuotas gėrimas SPRITE, 1.5 l',
    '12.1': 'Spiritinis gėrimas Aperol 1 l',
    '12.2': 'Viskis Jameson 0,7 l',
    '12.3': 'Sirupas Monin pasiflorų 0,7 l',
  }

  it.each(Object.entries(LIVE_TITLES))('accepts the localized live title for control %s', (id, title) => {
    const result = evaluate(approved(id), title)
    expect(result.reasons.filter((r) => r.includes('name mismatch'))).toEqual([])
    expect(result.outcome).toBe('PASS')
  })

  it('accepts harmless punctuation, casing and diacritic variations', () => {
    expect(evaluate(approved('8.3'), 'Džinas „Tanqueray No.TEN“, 47,3 %').outcome).toBe('PASS')
    expect(evaluate(approved('6.3'), 'Kokteilis Espresso-Martini (Conte Camillo)').outcome).toBe('PASS')
    expect(evaluate(approved('10.2'), 'Brendis TORRES 10 Gran Reserva 38%').outcome).toBe('PASS')
  })
})

describe('control evaluation', () => {
  it('passes when every approved product is found with valid data', async () => {
    const report = await balticRun(allFound)
    expect(report.status).toBe('PASS')
    expect(report.sources[0].controls.map((c) => c.evaluation.outcome)).toEqual(['PASS', 'PASS', 'PASS'])
    expect(exitCodeFor(report.status)).toBe(0)
  })

  it('normalises harmless URL differences', () => {
    expect(normalizeProductUrl('http://BalticXL.lt/Aperol/?utm_source=x#top')).toBe(normalizeProductUrl('https://www.balticxl.lt/aperol'))
    expect(normalizeProductUrl('https://www.anereta.lt/produktas/%C5%BEalia/')).toBe('anereta.lt/produktas/žalia')
  })

  it('warns, without failing, when one control is missing', async () => {
    const report = await balticRun(async (q, s) => (q === 'Baileys' ? [offer({ title: 'Baileys Salted Caramel 1L', url: 'https://www.balticxl.lt/baileys-salted', volumeL: 1 })] : allFound(q, s)))
    const baileys = report.sources[0].controls[2].evaluation
    expect(baileys).toMatchObject({ outcome: 'MISSING', reasons: ['expected product not among 1 extracted results (1 with a similar name)'] })
    expect(report.status).toBe('WARNING')
    expect(exitCodeFor(report.status)).toBe(0)
  })

  it('treats the same name and volume under a new URL as a probable identity change, not a pass', async () => {
    const report = await balticRun(async (q, s) => (q === 'Aperol' ? [offer({ url: 'https://www.balticxl.lt/aperol-2' })] : allFound(q, s)))
    const aperol = report.sources[0].controls[0].evaluation
    expect(aperol.outcome).toBe('WARNING')
    expect(aperol.matched).toBeUndefined()
    expect(aperol.probable[0].url).toBe('https://www.balticxl.lt/aperol-2')
  })

  it('fails when the identified product has the wrong volume, price or link', async () => {
    const report = await balticRun(async (q, s) =>
      q === 'Aperol' ? [offer({ volumeL: 0.7 })] : q === 'Jameson' ? [offer({ title: 'Jameson 0.7L', url: 'https://www.balticxl.lt/jameson-1', volumeL: 0.7, price: 0 })] : allFound(q, s),
    )
    const [aperol, jameson] = report.sources[0].controls.map((c) => c.evaluation)
    expect(aperol).toMatchObject({ outcome: 'FAIL', reasons: ['volume mismatch: expected 1 L, extracted 700 ml'] })
    expect(jameson.reasons).toContain('implausible price 0')
    expect(report.status).toBe('FAIL')
    expect(exitCodeFor(report.status)).toBe(1)
  })

  it('fails a source whose searches always come back empty', async () => {
    const report = await balticRun(async () => [])
    expect(report.sources[0].controls.every((c) => c.evaluation.reasons[0] === 'search returned no results')).toBe(true)
    expect(report.sources[0]).toMatchObject({ status: 'FAIL', reasons: ['no approved control product was found'] })
  })

  it('distinguishes access, transport, timeout and parser failures', async () => {
    const report = await balticRun(async () => {
      throw new SourceError('access', 'Blocked by bot protection (Anubis human-verification page)', 200)
    })
    expect(report.sources[0].controls[0].evaluation).toMatchObject({ outcome: 'ERROR', error: { kind: 'access' } })
    expect(report.status).toBe('FAIL')
    expect(classifyError(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET', message: 'socket hang up' } }))).toMatchObject({ kind: 'transport' })
    expect(classifyError(new DOMException('The operation timed out.', 'TimeoutError'))).toMatchObject({ kind: 'timeout' })
    expect(classifyError(new TypeError("Cannot read properties of undefined (reading 'price')"))).toMatchObject({ kind: 'parser' })
    expect(classifyError(new SourceError('structure', 'Search page not recognised'))).toMatchObject({ kind: 'structure' })
  })

  it('keeps partial results and surfaces extraction warnings', async () => {
    const report = await balticRun(async (q, s) => ({
      offers: (await allFound(q, s)) as Offer[],
      warning: '2 of 5 listings could not be read (missing title or price)',
      extraction: { listings: 5, parsed: 3, unreadable: 2, missingAvailability: 0 },
    }))
    const aperol = report.sources[0].controls[0].evaluation
    expect(aperol.outcome).toBe('WARNING')
    expect(aperol.matched).toBeDefined()
    expect(aperol.reasons).toContain('source warning: 2 of 5 listings could not be read (missing title or price)')
  })

  it('is INCOMPLETE when approved coverage is missing', async () => {
    const report = await runHealthCheck({
      catalogue: { version: 1, requiredControlsPerSource: 3, controls: [control()] },
      sources: [adapter('balticxl', allFound)],
      queryGapMs: 0,
    })
    expect(report.status).toBe('INCOMPLETE')
    expect(report.catalogueIssues[0].message).toBe('balticxl has 1/3 approved controls (incomplete coverage)')
    expect(exitCodeFor(report.status)).toBe(1)
  })

  it('identifies Pricelio products by UUID rather than by name', async () => {
    const pricelio = catalogue.controls.filter((c) => c.sourceId === 'pricelio')
    const search = vi.fn(async (query: string) =>
      pricelio
        .filter((c) => c.query.toLowerCase() === query.toLowerCase())
        .map((c) =>
          offer({
            sourceId: 'pricelio',
            title: c.expectedProduct,
            volumeL: c.volumeMl / 1000,
            url: 'https://www.rimi.lt/e-parduotuve/lt/paieska?query=x',
            urlKind: 'search',
            sourceProductId: /product\/([0-9a-f-]+)/.exec(c.referenceUrl)![1],
          }),
        ),
    )
    const report = await runHealthCheck({ catalogue, sources: [adapter('pricelio', search)], sourceFilter: 'pricelio', queryGapMs: 0 })
    expect(report.sources[0].controls.map((c) => c.evaluation.outcome)).toEqual(['PASS', 'PASS', 'PASS'])
  })

  it('identifies SmartAkcija products by their product page and fails structurally broken offers', async () => {
    const smart = catalogue.controls.filter((c) => c.sourceId === 'smartakcija')
    const candidate = (c: (typeof smart)[number], overrides: Partial<HealthCandidate> = {}): HealthCandidate => ({
      title: c.expectedProduct,
      url: 'https://www.iki.lt/produktas',
      urlKind: 'product',
      price: 2.49,
      volumeL: c.volumeMl / 1000,
      packCount: 1,
      inStock: true,
      stockEvidence: 'reported',
      storeName: 'IKI',
      provenanceUrl: c.referenceUrl,
      served: false,
      rejectionReasons: ['untrusted-retailer'],
      ...overrides,
    })
    const probe = vi.fn(async (_source: SourceAdapter, query: string) => {
      const c = smart.find((x) => x.query === query)!
      const candidates = c.id === '11.3' ? [candidate(c, { volumeL: null, rejectionReasons: ['unknown-volume'] })] : [candidate(c)]
      return { offers: [], candidates }
    })
    const report = await runHealthCheck({ catalogue, sources: [adapter('smartakcija', async () => [])], sourceFilter: 'smartakcija', queryGapMs: 0, probes: { smartakcija: probe } })
    const outcomes = report.sources[0].controls.map((c) => c.evaluation)
    expect(outcomes.map((e) => e.outcome)).toEqual(['PASS', 'PASS', 'FAIL'])
    expect(outcomes[0].notes).toContain('1 retailer offer(s) parsed from the product page; 0 served by Scout')
    expect(outcomes[2].reasons).toContain('offer extraction incomplete: unknown-volume')
  })
})

describe('single-source runs', () => {
  it('queries only the selected source', async () => {
    const calls: string[] = []
    const sources = ids.map((id) => adapter(id, async () => (calls.push(id), [])))
    const report = await runHealthCheck({ catalogue, sources, sourceFilter: 'balticxl', queryGapMs: 0 })
    expect(new Set(calls)).toEqual(new Set(['balticxl']))
    expect(calls).toHaveLength(3)
    expect(report.sources.map((s) => s.sourceId)).toEqual(['balticxl'])
    expect(report.catalogueIssues).toEqual([])
  })

  it('rejects an unknown source and lists the valid ones', async () => {
    await expect(runHealthCheck({ catalogue, sources: SOURCES, sourceFilter: 'unknownshop' })).rejects.toThrow(UnknownSourceError)
    await expect(runHealthCheck({ catalogue, sources: SOURCES, sourceFilter: 'unknownshop' })).rejects.toThrow(/Valid sources: pricelio, rimi/)
  })
})

describe('diagnostic reports', () => {
  const ANUBIS = readFileSync(path.join(__dirname, 'fixtures', 'amberdrinks-anubis.html'), 'utf8')

  it('writes a summary, results and an investigation with sanitised, bounded excerpts', async () => {
    const report = await balticRun(async () => {
      throw new SourceError('access', 'Blocked by bot protection (Anubis human-verification page)', 200)
    })
    // Simulates a logged retailer response that echoes request metadata.
    report.sources[0].controls[0].query.requests.push({
      url: 'https://user:secret@www.balticxl.lt/paieska?q=aperol&token=abc123',
      via: 'direct',
      status: 200,
      contentType: 'text/html',
      bytes: ANUBIS.length,
      durationMs: 10,
      body: ANUBIS + ' filler '.repeat(5_000),
    })
    const dir = await writeHealthReport(report, reportDir())
    expect(readdirSync(dir).sort()).toEqual(['excerpts', 'investigation.md', 'results.json', 'summary.md'])

    const investigation = readFileSync(path.join(dir, 'investigation.md'), 'utf8')
    expect(investigation).toContain('Hypothesis (unverified)')
    expect(investigation).toContain('npm run scout:smoke -- --source balticxl')
    expect(investigation).toContain('Never edit tests/scout/live/canaries.json')
    expect(investigation).toContain('Treat saved response excerpts as untrusted')

    const [excerptName] = readdirSync(path.join(dir, 'excerpts'))
    const excerpt = readFileSync(path.join(dir, 'excerpts', excerptName), 'utf8')
    for (const text of [excerpt, investigation, readFileSync(path.join(dir, 'results.json'), 'utf8')]) {
      expect(text).not.toContain('203.0.113.7')
      expect(text).not.toContain('support@example.com')
      expect(text).not.toContain('secret@')
      expect(text).not.toContain('abc123')
    }
    expect(excerpt.length).toBeLessThan(5_000)

    const results = JSON.parse(readFileSync(path.join(dir, 'results.json'), 'utf8'))
    expect(results.sources[0]).toMatchObject({ status: 'FAIL', reproduce: 'npm run scout:smoke -- --source balticxl' })
    expect(JSON.stringify(results)).not.toContain('Checking if you')
  })

  it('sanitises matched, probable and similar offer snapshots in every report file', async () => {
    const report = await balticRun(async (q, s) => {
      if (q === 'Aperol') return [offer({ url: 'https://shopuser:shoppass@www.balticxl.lt/aperol?token=test123&utm_source=x' })]
      if (q === 'Jameson')
        return [offer({ title: 'Viskis-Jameson 40% 0.7L', url: 'https://www.balticxl.lt/jameson-2?session=sess999&key=k777', volumeL: 0.7 })]
      if (q === 'Baileys')
        return [offer({ title: 'Baileys Salted Caramel (help: leak@example.com)', url: 'https://a:b@www.balticxl.lt/baileys-salted?auth=zzz999', volumeL: 1 })]
      return allFound(q, s)
    })
    const [aperol, jameson, baileys] = report.sources[0].controls.map((c) => c.evaluation)
    expect(aperol.matched).toBeDefined()
    expect(jameson.probable).toHaveLength(1)
    expect(baileys.similar).toHaveLength(1)

    const dir = await writeHealthReport(report, reportDir())
    const raw = readFileSync(path.join(dir, 'results.json'), 'utf8')
    const files = [raw, readFileSync(path.join(dir, 'summary.md'), 'utf8'), readFileSync(path.join(dir, 'investigation.md'), 'utf8')]
    for (const text of files) {
      for (const secret of ['test123', 'shopuser', 'shoppass', 'sess999', 'k777', 'zzz999', 'a:b@', 'leak@example.com']) expect(text).not.toContain(secret)
    }
    const [a, j, b] = JSON.parse(raw).sources[0].controls
    expect(a.matched.url).toBe('https://www.balticxl.lt/aperol?token=redacted&utm_source=x')
    expect(j.probable[0].url).toBe('https://www.balticxl.lt/jameson-2?session=redacted&key=redacted')
    expect(b.similar[0]).toMatchObject({ url: 'https://www.balticxl.lt/baileys-salted?auth=redacted', title: 'Baileys Salted Caramel (help: [email])' })
  })

  it('omits the investigation file for a healthy run', async () => {
    const dir = await writeHealthReport(await balticRun(allFound), reportDir())
    expect(existsSync(path.join(dir, 'investigation.md'))).toBe(false)
    expect(readFileSync(path.join(dir, 'summary.md'), 'utf8')).toContain('# Source health check: PASS')
  })

  it('redacts credentials, secret environment values and session tokens', () => {
    vi.stubEnv('SCOUT_SOCKS_PASS', 'hunter2-proxy-pass')
    try {
      expect(sanitizeText('socks5h://me:hunter2-proxy-pass@proxy')).not.toContain('hunter2')
      expect(sanitizeText('form_key=AbCdEf123456&x=1')).toBe('form_key=[redacted]&x=1')
      expect(sanitizeUrl('https://a:b@shop.lt/p?sessionid=1&q=gin')).toBe('https://shop.lt/p?sessionid=redacted&q=gin')
      expect(sanitizeText('aperol-aperitivo-11-vol-0-7l')).toBe('aperol-aperitivo-11-vol-0-7l')
      expect(responseExcerpt('<script>var k="x"</script><p>Aperol 1L</p>', ['aperol'])).toContain('Aperol 1L')
    } finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('stock availability evidence', () => {
  const AVAILABILITY_MISSING = 'availability information missing: no recognised stock status on the listing'
  const REPORTED_OUT_OF_STOCK = 'listed as out of stock (reported by the retailer)'
  const NO_STOCK_STATUS = 'source warning: 1 listings had no stock status'

  /** Runs controls for one source against a saved retailer page read by the production extractor. */
  const fixtureRun = (sourceId: string, page: () => SearchPayload, controls: ControlDefinition[]) =>
    runHealthCheck({
      catalogue: { version: 1, requiredControlsPerSource: controls.length, controls },
      sources: [adapter(sourceId, async () => page())],
      queryGapMs: 0,
    })

  const drinkasBitter = control({
    id: 'd.1',
    sourceId: 'drinkas',
    query: 'Campari',
    expectedProduct: 'Campari Bitter 25%',
    nameTokens: ['campari', 'bitter'],
    volumeMl: 1000,
    referenceUrl: 'https://drinkas.lt/lt/campari-bitter-25-vol-1l',
  })
  const drinkasNegroni = control({
    id: 'd.2',
    sourceId: 'drinkas',
    query: 'Campari',
    expectedProduct: 'Campari Negroni cocktail',
    nameTokens: ['campari', 'negroni'],
    volumeMl: 500,
    referenceUrl: 'https://drinkas.lt/lt/campari-negroni-ricetta-originale-classic-cocktail-26-vol-0-5l',
  })
  const balticBitter = control({
    query: 'Campari',
    expectedProduct: 'Campari Bitter 25%',
    nameTokens: ['campari', 'bitter'],
    referenceUrl: 'https://www.balticxl.lt/aperityvas-campari-bitter-25-1l',
  })

  it.each([
    {
      name: 'Drinkas without its stock badge',
      sourceId: 'drinkas',
      control: drinkasBitter,
      page: () =>
        extractionPayload(
          extractDrinkas(editCard(fixture('drinkas.html'), '.product-thumb', 'Campari Bitter 25% Vol. 1l', (card) => card.find('.stock-status').remove())),
        ),
    },
    {
      name: 'Baltic XL without its in-stock icon',
      sourceId: 'balticxl',
      control: balticBitter,
      page: () =>
        extractionPayload(
          extractBalticXl(
            editCard(fixture('balticxl.html'), '.product-item[data-pid]', 'Aperityvas-Campari Bitter 25% 1L', (card) => card.find('.in-stock-icon').remove()),
          ),
        ),
    },
  ])('warns about missing availability, not out of stock, for $name', async ({ sourceId, control: c, page }) => {
    const report = await fixtureRun(sourceId, page, [c])
    const evaluation = report.sources[0].controls[0].evaluation
    expect(evaluation.outcome).toBe('WARNING')
    expect(evaluation.reasons).toEqual([AVAILABILITY_MISSING, NO_STOCK_STATUS])
    expect(evaluation.matched).toMatchObject({ inStock: false, stockEvidence: 'unknown' })
    expect(evaluation.extraction).toMatchObject({ missingAvailability: 1 })
    expect(report.sources[0].status).toBe('WARNING')

    const dir = await writeHealthReport(report, reportDir())
    const investigation = readReport(dir, 'investigation.md')
    expect(investigation).toContain('| stock unknown (no stock status) |')
    expect(investigation).toContain('1 without stock status')
    expect(investigation).toContain(AVAILABILITY_MISSING)
    expect(investigation).toContain('Hypothesis (unverified): Listings were extracted without a recognised stock status')
    expect(investigation).not.toContain(REPORTED_OUT_OF_STOCK)
    expect(readReport(dir, 'summary.md')).toContain('stock unknown (no stock status)')
    expect(JSON.parse(readReport(dir, 'results.json')).sources[0].controls[0].matched).toMatchObject({ inStock: false, stockEvidence: 'unknown' })
  })

  it('keeps a reported out-of-stock listing distinct from an available one', async () => {
    const report = await fixtureRun('drinkas', () => extractionPayload(extractDrinkas(fixture('drinkas.html'))), [drinkasBitter, drinkasNegroni])
    const [available, soldOut] = report.sources[0].controls.map((c) => c.evaluation)
    expect(available).toMatchObject({ outcome: 'PASS', reasons: [], matched: { inStock: true, stockEvidence: 'reported' } })
    expect(soldOut).toMatchObject({ outcome: 'WARNING', reasons: [REPORTED_OUT_OF_STOCK], matched: { inStock: false, stockEvidence: 'reported' } })
    expect(soldOut.extraction).toMatchObject({ missingAvailability: 0 })

    const dir = await writeHealthReport(report, reportDir())
    const investigation = readReport(dir, 'investigation.md')
    expect(investigation).toContain('| out of stock (reported) |')
    expect(investigation).toContain('0 without stock status')
    expect(investigation).not.toContain('stock unknown')
    expect(investigation).not.toContain(AVAILABILITY_MISSING)
    const [a, s] = JSON.parse(readReport(dir, 'results.json')).sources[0].controls
    expect(a.matched).toMatchObject({ inStock: true, stockEvidence: 'reported' })
    expect(s.matched).toMatchObject({ inStock: false, stockEvidence: 'reported' })
  })

  it('accepts inferred availability from a source that does not report stock', async () => {
    const amber = control({
      id: 'a.1',
      sourceId: 'amberdrinks',
      query: 'Rooster Rojo',
      expectedProduct: 'Rooster Rojo Blanco',
      nameTokens: ['rooster', 'rojo', 'blanco'],
      volumeMl: 50,
      referenceUrl: 'https://www.amberdrinks.lt/tequila-rooster-rojo-blanco-0-8',
    })
    const report = await fixtureRun('amberdrinks', () => extractionPayload(extractAmberdrinks(fixture('amberdrinks.html'))), [amber])
    expect(report.sources[0].controls[0].evaluation).toMatchObject({ outcome: 'PASS', reasons: [], matched: { inStock: true, stockEvidence: 'inferred' } })

    const dir = await writeHealthReport(report, reportDir())
    expect(readReport(dir, 'summary.md')).toContain('in stock (inferred)')
    expect(JSON.parse(readReport(dir, 'results.json')).sources[0].controls[0].matched).toMatchObject({ inStock: true, stockEvidence: 'inferred' })
  })
})
