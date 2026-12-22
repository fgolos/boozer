/** Owner-approved control products for manual source health checks (see tests/scout/live/canaries.json). */

export type ControlDefinition = {
  /** Stable catalogue ID, e.g. "9.1". */
  id: string
  sourceId: string
  /** Exact query sent through the production adapter. */
  query: string
  /** Owner-verified product name, for humans and reports. */
  expectedProduct: string
  /** Normalised tokens every identity-matched title must contain (brand and variant); also used to describe near misses. */
  nameTokens: string[]
  volumeMl: number
  /** Owner-verified product page (Pricelio product UUID page, SmartAkcija product page, or retailer page). */
  referenceUrl: string
  approvedBy: string
  /** ISO date of the owner's manual verification. */
  confirmedAt: string
}

export type ControlCatalogue = {
  version: number
  requiredControlsPerSource: number
  controls: ControlDefinition[]
}

export type CatalogueIssue = { controlId?: string; sourceId?: string; message: string }

export type CatalogueCoverage = { sourceId: string; approved: number; required: number; complete: boolean }

export type CatalogueValidation = {
  /** Approved, well-formed controls for registered sources. */
  controls: ControlDefinition[]
  coverage: CatalogueCoverage[]
  issues: CatalogueIssue[]
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export const PRICELIO_ID_RE = /\/product\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i
export const RIMI_CODE_RE = /\/p\/(\d+)(?:[/?#]|$)/

export const pricelioProductId = (url: string) => PRICELIO_ID_RE.exec(url)?.[1].toLowerCase() ?? null
export const rimiProductCode = (url: string) => RIMI_CODE_RE.exec(url)?.[1] ?? null

/** Lower-cased host (without www) + decoded path without trailing slash; scheme, query and hash are ignored. */
export function normalizeProductUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    let pathname = url.pathname
    try {
      pathname = decodeURIComponent(pathname)
    } catch {
      // Keep the raw path when it is not valid percent-encoding.
    }
    return `${host}${pathname.toLowerCase().replace(/\/+$/, '')}`
  } catch {
    return null
  }
}

/** The product a control's reference points at, normalised the same way the health check identifies listings. */
export function referenceKey(sourceId: string, referenceUrl: string): string | null {
  if (sourceId === 'pricelio') return pricelioProductId(referenceUrl)
  if (sourceId === 'rimi') return rimiProductCode(referenceUrl)
  return normalizeProductUrl(referenceUrl)
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}

function controlProblems(c: Partial<ControlDefinition>): string[] {
  const problems: string[] = []
  if (typeof c.query !== 'string' || c.query.trim().length < 2) problems.push('query is missing')
  if (typeof c.expectedProduct !== 'string' || !c.expectedProduct.trim()) problems.push('expectedProduct is missing')
  if (!Array.isArray(c.nameTokens) || c.nameTokens.length === 0) problems.push('nameTokens are missing')
  if (typeof c.volumeMl !== 'number' || !(c.volumeMl > 0)) problems.push('volumeMl must be a positive number')
  if (!isHttpUrl(c.referenceUrl)) problems.push('referenceUrl must be an http(s) URL')
  else if (c.sourceId === 'pricelio' && !PRICELIO_ID_RE.test(c.referenceUrl)) problems.push('Pricelio referenceUrl must contain a product UUID')
  else if (c.sourceId === 'rimi' && !RIMI_CODE_RE.test(c.referenceUrl)) problems.push('Rimi referenceUrl must contain a /p/<code> product code')
  return problems
}

function approvalProblem(c: Partial<ControlDefinition>): string | null {
  if (c.approvedBy !== 'owner') return 'not owner-approved'
  if (typeof c.confirmedAt !== 'string' || !ISO_DATE.test(c.confirmedAt) || Number.isNaN(Date.parse(c.confirmedAt))) {
    return 'missing a valid confirmation date'
  }
  return null
}

/**
 * Checks the catalogue against the registered sources. Malformed, unapproved or unknown-source controls are
 * excluded and reported; sources without enough approved controls are reported as incomplete coverage.
 */
export function validateCatalogue(input: unknown, sourceIds: string[]): CatalogueValidation {
  const issues: CatalogueIssue[] = []
  const raw = input as Partial<ControlCatalogue> | null
  const required = typeof raw?.requiredControlsPerSource === 'number' && raw.requiredControlsPerSource > 0 ? raw.requiredControlsPerSource : 3
  if (!raw || !Array.isArray(raw.controls)) {
    issues.push({ message: 'Catalogue has no controls array' })
  }
  const registered = new Set(sourceIds)
  const seen = new Set<string>()
  const references = new Map<string, string>()
  const controls: ControlDefinition[] = []

  for (const entry of Array.isArray(raw?.controls) ? raw.controls : []) {
    const c = (entry ?? {}) as Partial<ControlDefinition>
    if (typeof c.id !== 'string' || !c.id) {
      issues.push({ sourceId: c.sourceId, message: 'Control has no id' })
      continue
    }
    if (seen.has(c.id)) {
      issues.push({ controlId: c.id, sourceId: c.sourceId, message: `Duplicate control id ${c.id}` })
      continue
    }
    seen.add(c.id)
    if (typeof c.sourceId !== 'string' || !registered.has(c.sourceId)) {
      issues.push({ controlId: c.id, sourceId: c.sourceId, message: `Control ${c.id} references unregistered source "${String(c.sourceId)}"` })
      continue
    }
    const problems = controlProblems(c)
    if (problems.length) {
      issues.push({ controlId: c.id, sourceId: c.sourceId, message: `Control ${c.id} is invalid: ${problems.join('; ')}` })
      continue
    }
    const approval = approvalProblem(c)
    if (approval) {
      issues.push({ controlId: c.id, sourceId: c.sourceId, message: `Control ${c.id} is ${approval}; it does not count towards coverage` })
      continue
    }
    const key = `${c.sourceId}\u0000${referenceKey(c.sourceId, c.referenceUrl as string)}`
    const original = references.get(key)
    if (original) {
      issues.push({
        controlId: c.id,
        sourceId: c.sourceId,
        message: `Control ${c.id} references the same product as control ${original} in ${c.sourceId}; it does not count towards coverage`,
      })
      continue
    }
    references.set(key, c.id)
    controls.push(c as ControlDefinition)
  }

  const coverage = sourceIds.map((sourceId) => {
    const approved = controls.filter((c) => c.sourceId === sourceId).length
    return { sourceId, approved, required, complete: approved >= required }
  })
  for (const c of coverage) {
    if (!c.complete) issues.push({ sourceId: c.sourceId, message: `${c.sourceId} has ${c.approved}/${c.required} approved controls (incomplete coverage)` })
  }
  return { controls, coverage, issues }
}
