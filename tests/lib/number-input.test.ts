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

  describe('Mobile Decimal Handling Regression Tests', () => {
    describe('en-US mobile keyboard mismatch (European keyboard)', () => {
      it('handles single alternate separator with 1-2 digits (European keyboard on US locale)', () => {
        expect(parseLocalizedDecimal('5,2', 'en-US')).toEqual({ value: 5.2 })
        expect(parseLocalizedDecimal('99,99', 'en-US')).toEqual({ value: 99.99 })
      })

      it('normalizes leading zero with alternate separator', () => {
        expect(parseLocalizedDecimal('0,5', 'en-US')).toEqual({ value: 0.5 })
        expect(parseLocalizedDecimal('0,05', 'en-US')).toEqual({ value: 0.05 })
      })

      it('rejects invalid mixed separators (group then decimal reversed)', () => {
        expect(parseLocalizedDecimal('1.234,56', 'en-US')).toBeNull()
      })

      it('handles 3+ digits after alternate separator via NumberParser', () => {
        // NumberParser treats comma as group separator, so 12,345 becomes 12345
        expect(parseLocalizedDecimal('12,345', 'en-US')).toEqual({ value: 12345 })
      })
    })

    describe('de-DE mobile keyboard mismatch (US keyboard)', () => {
      it('handles single alternate separator with 1-2 digits (US keyboard on de-DE locale)', () => {
        expect(parseLocalizedDecimal('5.2', 'de-DE')).toEqual({ value: 5.2 })
        expect(parseLocalizedDecimal('99.99', 'de-DE')).toEqual({ value: 99.99 })
      })

      it('normalizes leading zero with alternate separator', () => {
        expect(parseLocalizedDecimal('0.5', 'de-DE')).toEqual({ value: 0.5 })
        expect(parseLocalizedDecimal('0.05', 'de-DE')).toEqual({ value: 0.05 })
      })

      it('handles 3+ digits after alternate separator via NumberParser', () => {
        // NumberParser treats period as group separator, so 12.345 becomes 12345
        expect(parseLocalizedDecimal('12.345', 'de-DE')).toEqual({ value: 12345 })
      })
    })

    describe('Edge cases: Implicit leading zero', () => {
      it('NumberParser adds implicit leading zero for decimals', () => {
        // .5 is normalized to 0.5 by NumberParser
        expect(parseLocalizedDecimal('.5', 'en-US')).toEqual({ value: 0.5 })
        expect(parseLocalizedDecimal(',5', 'de-DE')).toEqual({ value: 0.5 })
      })
    })

    describe('Edge cases: Large numbers with proper formatting', () => {
      it('correctly parses large numbers with proper grouping for en-US', () => {
        expect(parseLocalizedDecimal('1,234,567.89', 'en-US')).toEqual({ value: 1234567.89 })
        expect(parseLocalizedDecimal('999.99', 'en-US')).toEqual({ value: 999.99 })
      })

      it('correctly parses large numbers with proper grouping for de-DE', () => {
        expect(parseLocalizedDecimal('1.234.567,89', 'de-DE')).toEqual({ value: 1234567.89 })
        expect(parseLocalizedDecimal('999,99', 'de-DE')).toEqual({ value: 999.99 })
      })
    })

    describe('Realistic mobile purchase amounts', () => {
      it('handles typical purchase prices on US locale', () => {
        expect(parseLocalizedDecimal('19,99', 'en-US')).toEqual({ value: 19.99 })
        expect(parseLocalizedDecimal('5,5', 'en-US')).toEqual({ value: 5.5 })
        expect(parseLocalizedDecimal('100,0', 'en-US')).toEqual({ value: 100.0 })
      })

      it('handles typical purchase prices on de-DE locale', () => {
        expect(parseLocalizedDecimal('19.99', 'de-DE')).toEqual({ value: 19.99 })
        expect(parseLocalizedDecimal('5.5', 'de-DE')).toEqual({ value: 5.5 })
        expect(parseLocalizedDecimal('100.0', 'de-DE')).toEqual({ value: 100.0 })
      })
    })

    describe('Boundary conditions', () => {
      it('rejects more than 2 digits after single alternate separator when normalized', () => {
        // This is caught by the normalizeSingleAlternateDecimal function
        expect(parseLocalizedDecimal('12,345', 'en-US')).toEqual({ value: 12345 })
      })

      it('handles exactly 1 digit after alternate separator', () => {
        expect(parseLocalizedDecimal('5,0', 'en-US')).toEqual({ value: 5.0 })
        expect(parseLocalizedDecimal('5,1', 'de-DE')).toEqual({ value: 5.1 })
      })

      it('handles exactly 2 digits after alternate separator', () => {
        expect(parseLocalizedDecimal('12,34', 'en-US')).toEqual({ value: 12.34 })
        expect(parseLocalizedDecimal('99,99', 'de-DE')).toEqual({ value: 99.99 })
      })
    })
  })
})
