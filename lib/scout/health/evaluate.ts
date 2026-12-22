import { tokenize } from '../match'
import { formatVolume } from '../normalize'
import { classifyError, type ExtractionStats } from '../sources/http'
import type { SourceFailureKind, StockEvidence } from '../types'
import { RIMI_CODE_RE, normalizeProductUrl, pricelioProductId, rimiProductCode, type ControlDefinition } from './catalogue'
import type { HealthCandidate, ProbeResult, SourceProfile } from './sources'

export type HealthStatus = 'PASS' | 'WARNING' | 'FAIL' | 'INCOMPLETE'
export type ControlOutcome = 'PASS' | 'WARNING' | 'MISSING' | 'FAIL' | 'ERROR'
export type FailureKind = SourceFailureKind
export { classifyError }

export type OfferSnapshot = {
  title: string
  storeName: string
  price: number
  volume: string
  inStock: boolean
  stockEvidence: StockEvidence
  url: string | null
  served: boolean
  identity?: string
  rejectionReasons?: string[]
}

export type ControlEvaluation = {
  outcome: ControlOutcome
  /** Problems that make the outcome non-PASS. */
  reasons: string[]
  /** Context that does not change the outcome. */
  notes: string[]
  matched?: OfferSnapshot
  /** Same name and volume but a different identity, e.g. a changed product URL. */
  probable: OfferSnapshot[]
  /** Listings sharing the control's name tokens, for expected-vs-actual comparison. */
  similar: OfferSnapshot[]
  resultCount: number
  servedCount: number
  extraction?: ExtractionStats
  warning?: string
  error?: { kind: FailureKind; message: string; status?: number }
}

const MIN_PRICE = 0.2
const MAX_PRICE = 1_000

export { normalizeProductUrl }

export function referenceIdentity(profile: SourceProfile, referenceUrl: string): string | null {
  switch (profile.identity) {
    case 'pricelio-id':
      return pricelioProductId(referenceUrl)
    case 'rimi-code':
      return rimiProductCode(referenceUrl)
    default:
      return normalizeProductUrl(referenceUrl)
  }
}

export function candidateIdentity(profile: SourceProfile, candidate: HealthCandidate): string | null {
  switch (profile.identity) {
    case 'pricelio-id':
      return candidate.sourceProductId?.toLowerCase() ?? null
    case 'rimi-code':
      return candidate.url ? (RIMI_CODE_RE.exec(new URL(candidate.url).pathname)?.[1] ?? null) : null
    case 'smartakcija-page':
      return normalizeProductUrl(candidate.provenanceUrl)
    default:
      return normalizeProductUrl(candidate.url)
  }
}

function snapshot(profile: SourceProfile, c: HealthCandidate): OfferSnapshot {
  return {
    title: c.title,
    storeName: c.storeName,
    price: c.price,
    volume: formatVolume(c.volumeL, c.packCount),
    inStock: c.inStock,
    stockEvidence: c.stockEvidence,
    url: c.url,
    served: c.served,
    identity: candidateIdentity(profile, c) ?? undefined,
    ...(c.rejectionReasons?.length ? { rejectionReasons: c.rejectionReasons } : {}),
  }
}

const volumeMatches = (c: HealthCandidate, volumeMl: number) =>
  c.volumeL != null && c.packCount === 1 && Math.abs(c.volumeL * 1000 - volumeMl) <= 1

function nameMatches(c: HealthCandidate, tokens: string[]): boolean {
  const titleTokens = tokenize(c.title)
  return tokens.every((token) => titleTokens.includes(token))
}

const SMARTAKCIJA_STRUCTURAL_REJECTIONS = new Set(['invalid-price', 'missing-retailer-url', 'missing-structured-offer', 'unknown-volume'])

function isHttpUrl(value: string | null): boolean {
  if (!value) return false
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}

const AVAILABILITY_MISSING = 'availability information missing: no recognised stock status on the listing'

/** Separates a retailer-reported sell-out from a listing whose stock marker could not be read. */
function stockWarning(profile: SourceProfile, c: HealthCandidate): string | null {
  if (typeof c.inStock !== 'boolean') return AVAILABILITY_MISSING
  if (!profile.availability || c.stockEvidence === 'inferred') return null
  if (c.stockEvidence !== 'reported') return AVAILABILITY_MISSING
  return c.inStock ? null : 'listed as out of stock (reported by the retailer)'
}

/** Validates one identity-matched listing; returns failure and warning reasons. */
function checkCandidate(profile: SourceProfile, control: ControlDefinition, c: HealthCandidate) {
  const fails: string[] = []
  const warns: string[] = []
  if (!nameMatches(c, control.nameTokens)) {
    const missing = control.nameTokens.filter((token) => !tokenize(c.title).includes(token))
    fails.push(
      `product name mismatch: reference identity matched but title "${c.title}" lacks expected name token(s) ${missing.map((t) => `"${t}"`).join(', ')} (expected ${control.expectedProduct})`,
    )
  }
  const expected = formatVolume(control.volumeMl / 1000)
  if (c.volumeL == null) fails.push(`volume not extracted (expected ${expected})`)
  else if (!volumeMatches(c, control.volumeMl)) fails.push(`volume mismatch: expected ${expected}, extracted ${formatVolume(c.volumeL, c.packCount)}`)
  if (!Number.isFinite(c.price) || c.price < MIN_PRICE || c.price > MAX_PRICE) fails.push(`implausible price ${c.price}`)
  if (profile.linkKind === 'search') {
    if (!isHttpUrl(c.url)) warns.push('no retailer link (source provides search links only)')
  } else if (!isHttpUrl(c.url)) {
    fails.push('missing or invalid product link')
  } else if (profile.linkKind === 'product' && c.urlKind && c.urlKind !== 'product') {
    warns.push(`link is a ${c.urlKind} page, not a product page`)
  }
  const stock = stockWarning(profile, c)
  if (stock) warns.push(stock)
  const structural = (c.rejectionReasons ?? []).filter((r) => SMARTAKCIJA_STRUCTURAL_REJECTIONS.has(r))
  if (structural.length) fails.push(`offer extraction incomplete: ${structural.join(', ')}`)
  return { fails, warns }
}

export function evaluateControl(
  profile: SourceProfile,
  control: ControlDefinition,
  probe: { result?: ProbeResult; error?: unknown },
): ControlEvaluation {
  if (!probe.result) {
    const error = classifyError(probe.error)
    return {
      outcome: 'ERROR',
      reasons: [`${error.kind} failure: ${error.message}`],
      notes: [],
      probable: [],
      similar: [],
      resultCount: 0,
      servedCount: 0,
      error,
    }
  }

  const { candidates, offers, warning, extraction } = probe.result
  const expectedId = referenceIdentity(profile, control.referenceUrl)
  const matches = candidates.filter((c) => expectedId != null && candidateIdentity(profile, c) === expectedId)
  const named = candidates.filter((c) => nameMatches(c, control.nameTokens))
  const base = {
    notes: [] as string[],
    similar: named.slice(0, 5).map((c) => snapshot(profile, c)),
    resultCount: candidates.length,
    servedCount: offers.length,
    extraction,
    ...(warning ? { warning } : {}),
  }
  const sourceWarnings = warning ? [`source warning: ${warning}`] : []

  if (matches.length === 0) {
    const probable = named.filter((c) => volumeMatches(c, control.volumeMl))
    if (probable.length) {
      return {
        ...base,
        outcome: 'WARNING',
        reasons: [
          `reference identity not found; ${probable.length} listing(s) with the same name and volume have a different identity`,
          ...sourceWarnings,
        ],
        probable: probable.slice(0, 5).map((c) => snapshot(profile, c)),
      }
    }
    const why =
      candidates.length === 0
        ? 'search returned no results'
        : `expected product not among ${candidates.length} extracted results${named.length ? ` (${named.length} with a similar name)` : ''}`
    return { ...base, outcome: 'MISSING', reasons: [why, ...sourceWarnings], probable: [] }
  }

  const checked = matches
    .map((c) => ({ c, ...checkCandidate(profile, control, c) }))
    .sort((a, b) => a.fails.length - b.fails.length || a.warns.length - b.warns.length || Number(b.c.served) - Number(a.c.served))
  const best = checked[0]
  const notes = [...base.notes]
  if (profile.identity === 'smartakcija-page') {
    const served = matches.filter((c) => c.served).length
    notes.push(`${matches.length} retailer offer(s) parsed from the product page; ${served} served by Scout`)
  }
  const reasons = [...best.fails, ...best.warns, ...sourceWarnings]
  const outcome: ControlOutcome = best.fails.length ? 'FAIL' : reasons.length ? 'WARNING' : 'PASS'
  return { ...base, notes, outcome, reasons, matched: snapshot(profile, best.c), probable: [] }
}

export type SourceVerdict = { status: HealthStatus; reasons: string[] }

/**
 * FAIL: any search error, an invalid matched listing, or no control found at all.
 * INCOMPLETE: fewer approved controls than required. WARNING: missing or degraded controls.
 */
export function sourceVerdict(
  controls: ControlEvaluation[],
  coverage: { approved: number; required: number },
  slowNote?: string,
): SourceVerdict {
  const reasons: string[] = []
  const errors = controls.filter((c) => c.outcome === 'ERROR')
  const failed = controls.filter((c) => c.outcome === 'FAIL')
  const found = controls.filter((c) => c.matched)
  const notPass = controls.filter((c) => c.outcome !== 'PASS')
  if (errors.length) reasons.push(`${errors.length} control search(es) failed (${[...new Set(errors.map((c) => c.error?.kind))].join(', ')})`)
  if (failed.length) reasons.push(`${failed.length} control(s) found with invalid extracted data`)
  if (controls.length > 0 && found.length === 0) reasons.push('no approved control product was found')
  const fail = errors.length > 0 || failed.length > 0 || (controls.length > 0 && found.length === 0)
  const incomplete = coverage.approved < coverage.required
  if (incomplete) reasons.push(`incomplete coverage: ${coverage.approved}/${coverage.required} approved controls`)
  if (!fail && notPass.length) reasons.push(`${notPass.length} control(s) need investigation`)
  if (slowNote) reasons.push(slowNote)
  const status: HealthStatus = fail ? 'FAIL' : incomplete ? 'INCOMPLETE' : notPass.length || slowNote ? 'WARNING' : 'PASS'
  return { status, reasons }
}

const SEVERITY: Record<HealthStatus, number> = { PASS: 0, WARNING: 1, INCOMPLETE: 2, FAIL: 3 }

export function worstStatus(statuses: HealthStatus[]): HealthStatus {
  return statuses.reduce<HealthStatus>((worst, s) => (SEVERITY[s] > SEVERITY[worst] ? s : worst), 'PASS')
}
