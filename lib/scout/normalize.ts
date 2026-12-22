const UNIT_TO_L: Record<string, number> = { ml: 0.001, cl: 0.01, dl: 0.1, l: 1, ltr: 1, litr: 1 }

const NUM = '(\\d+(?:[.,]\\d+)?)'
const UNIT = '(ml|cl|dl|ltr|litr|l)(?![a-z0-9ąčęėįšųūž])'
const PACK_RE = new RegExp(`(\\d+)\\s*[x×*]\\s*${NUM}\\s*${UNIT}`, 'i')
const PACK_SUFFIX_RE = new RegExp(`${NUM}\\s*${UNIT}\\s*[x×*]\\s*(\\d+)`, 'i')
const SINGLE_RE = new RegExp(`(?<!\\d)(?<!\\d[.,])${NUM}\\s*${UNIT}`, 'gi')
const ABV_RE = /(\d+(?:[.,]\d+)?)\s*%/

const toNumber = (s: string) => Number(s.replace(',', '.'))

export type ParsedSize = { volumeL: number; packCount: number }

export function parseSize(text: string): ParsedSize | null {
  const pack = PACK_RE.exec(text)
  if (pack) {
    const volumeL = toNumber(pack[2]) * UNIT_TO_L[pack[3].toLowerCase()]
    return sane(volumeL) ? { volumeL: round(volumeL), packCount: Number(pack[1]) } : null
  }
  const suffix = PACK_SUFFIX_RE.exec(text)
  if (suffix) {
    const volumeL = toNumber(suffix[1]) * UNIT_TO_L[suffix[2].toLowerCase()]
    return sane(volumeL) ? { volumeL: round(volumeL), packCount: Number(suffix[3]) } : null
  }
  const matches = [...text.matchAll(SINGLE_RE)]
  // Prefer the last size mention: titles like "Campari 25% Vol. 1l" or "... 0,7 l"
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i]
    const volumeL = toNumber(m[1]) * UNIT_TO_L[m[2].toLowerCase()]
    if (sane(volumeL)) return { volumeL: round(volumeL), packCount: 1 }
  }
  return null
}

export function parseAbv(text: string): number | null {
  const m = ABV_RE.exec(text)
  if (!m) return null
  const abv = toNumber(m[1])
  return abv >= 0 && abv <= 96 ? abv : null
}

export function parsePrice(text: string | null | undefined): number | null {
  if (!text) return null
  const cleaned = text.replace(/\s|&nbsp;|\u00a0/g, '').replace(/€|eur/gi, '')
  const m = /(\d+(?:[.,]\d{1,2})?)/.exec(cleaned)
  if (!m) return null
  const n = toNumber(m[1])
  return Number.isFinite(n) ? n : null
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9%.,]+/g, ' ')
    .trim()
}

export function formatVolume(volumeL: number | null, packCount = 1): string {
  if (volumeL == null) return '?'
  const base = volumeL >= 1 ? `${trimZeros(volumeL)} L` : `${Math.round(volumeL * 1000)} ml`
  return packCount > 1 ? `${packCount}×${base}` : base
}

const round = (n: number) => Math.round(n * 10000) / 10000
const sane = (l: number) => l >= 0.02 && l <= 30
const trimZeros = (n: number) => String(Math.round(n * 1000) / 1000)
