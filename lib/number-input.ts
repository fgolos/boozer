import { NumberParser } from '@internationalized/number'

type ParsedDecimal = {
  value: number
}

const parserCache = new Map<string, NumberParser>()

type LocaleSymbols = {
  decimal: string
  group: string
}

const localeSymbolsCache = new Map<string, LocaleSymbols>()

function getParser(locale?: string): NumberParser {
  const resolvedLocale = locale || 'en-US'
  let parser = parserCache.get(resolvedLocale)
  if (!parser) {
    parser = new NumberParser(resolvedLocale, { style: 'decimal' })
    parserCache.set(resolvedLocale, parser)
  }
  return parser
}

function getLocaleSymbols(locale?: string): LocaleSymbols {
  const resolvedLocale = locale || 'en-US'
  let symbols = localeSymbolsCache.get(resolvedLocale)
  if (!symbols) {
    const parts = new Intl.NumberFormat(resolvedLocale).formatToParts(12345.6)
    symbols = {
      decimal: parts.find((part) => part.type === 'decimal')?.value ?? '.',
      group: parts.find((part) => part.type === 'group')?.value ?? ',',
    }
    localeSymbolsCache.set(resolvedLocale, symbols)
  }
  return symbols
}

function hasInvalidMixedSeparators(value: string, locale?: string): boolean {
  if (!value.includes('.') || !value.includes(',')) return false

  const { decimal, group } = getLocaleSymbols(locale)
  if (decimal === group) return true
  if (decimal !== '.' && decimal !== ',') return true
  if (group !== '.' && group !== ',') return true

  const lastDecimal = value.lastIndexOf(decimal)
  const lastGroup = value.lastIndexOf(group)
  return lastGroup > lastDecimal
}

export function parseLocalizedDecimal(rawValue: string, locale?: string): ParsedDecimal | null {
  const trimmed = rawValue.trim()
  if (!trimmed) return null
  if (hasInvalidMixedSeparators(trimmed, locale)) return null

  const parser = getParser(locale)
  const value = parser.parse(trimmed)

  if (!Number.isFinite(value)) return null
  return { value }
}