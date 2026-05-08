import { describe, expect, it } from 'vitest'
import { parseLocalizedDecimal } from '@/lib/number-input'

describe('parseLocalizedDecimal', () => {
  it('returns null for empty values', () => {
    expect(parseLocalizedDecimal('')).toBeNull()
    expect(parseLocalizedDecimal('   ')).toBeNull()
  })

  it('parses standard decimal values for en-US', () => {
    expect(parseLocalizedDecimal('12.34', 'en-US')).toEqual({ value: 12.34 })
    expect(parseLocalizedDecimal('1,234.56', 'en-US')).toEqual({ value: 1234.56 })
  })

  it('normalizes a single alternate decimal separator for en-US keyboard mismatch', () => {
    expect(parseLocalizedDecimal('12,5', 'en-US')).toEqual({ value: 12.5 })
  })

  it('rejects invalid mixed separators for en-US', () => {
    expect(parseLocalizedDecimal('1.234,56', 'en-US')).toBeNull()
  })

  it('parses values for de-DE locale', () => {
    expect(parseLocalizedDecimal('12,34', 'de-DE')).toEqual({ value: 12.34 })
    expect(parseLocalizedDecimal('1.234,56', 'de-DE')).toEqual({ value: 1234.56 })
  })

  it('normalizes alternate decimal separator for de-DE keyboard mismatch', () => {
    expect(parseLocalizedDecimal('12.5', 'de-DE')).toEqual({ value: 12.5 })
  })

  it('rejects malformed values', () => {
    expect(parseLocalizedDecimal('abc', 'en-US')).toBeNull()
    expect(parseLocalizedDecimal('12.34.56', 'en-US')).toBeNull()
  })
})
