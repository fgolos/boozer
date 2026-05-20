import { describe, expect, it } from 'vitest'
import {
  calculateSpendTotals,
  comparePurchasesByRecency,
  computePricePerLiter,
  formatPrice,
  formatPricePerLiter,
  getHostname,
  getProductUrlLink,
  getPurchaseDisplayName,
  type Purchase,
} from '@/lib/types'

describe('computePricePerLiter', () => {
  it('computes euro per liter for valid values', () => {
    expect(computePricePerLiter('7.50', 750)).toBe(10)
    expect(computePricePerLiter(5, 500)).toBe(10)
  })

  it('returns zero for zero price', () => {
    expect(computePricePerLiter(0, 750)).toBe(0)
  })

  it('returns null for invalid, zero, or negative price', () => {
    expect(computePricePerLiter('oops', 750)).toBeNull()
    expect(computePricePerLiter('-5', 750)).toBeNull()
    expect(computePricePerLiter(-10, 500)).toBeNull()
  })

  it('returns null for null, zero, or negative volume', () => {
    expect(computePricePerLiter('10', null)).toBeNull()
    expect(computePricePerLiter('10', 0)).toBeNull()
    expect(computePricePerLiter('10', -500)).toBeNull()
  })
})

describe('formatPricePerLiter', () => {
  it('formats value to 2 decimals with suffix', () => {
    expect(formatPricePerLiter(10)).toBe('€10.00/L')
    expect(formatPricePerLiter(10.456)).toBe('€10.46/L')
  })

  it('returns em dash for null', () => {
    expect(formatPricePerLiter(null)).toBe('—')
  })
})

describe('formatPrice', () => {
  it('formats values as EUR currency', () => {
    const formatted = formatPrice('1234.5')
    expect(formatted).toContain('€')
    expect(formatted).toContain('1,234.50')
  })
})

describe('calculateSpendTotals', () => {
  it('calculates day/week/month/year/all-time buckets', () => {
    const purchases = [
      { purchased_at: '2026-05-08', quantity: 2, unit_price_eur: '10.00' },
      { purchased_at: '2026-05-06', quantity: 1, unit_price_eur: '5.00' },
      { purchased_at: '2026-05-01', quantity: 1, unit_price_eur: '15.00' },
      { purchased_at: '2026-01-03', quantity: 3, unit_price_eur: '8.00' },
      { purchased_at: '2025-12-31', quantity: 1, unit_price_eur: '99.00' },
    ]

    const now = new Date(2026, 4, 8, 10, 30, 0)
    const totals = calculateSpendTotals(purchases, now)

    expect(totals.day).toBe(20)
    expect(totals.week).toBe(25)
    expect(totals.month).toBe(40)
    expect(totals.year).toBe(64)
    expect(totals.allTime).toBe(163)
  })

  it('defaults invalid quantity to 1 and skips NaN totals', () => {
    const totals = calculateSpendTotals(
      [
        { purchased_at: '2026-05-08', quantity: 0, unit_price_eur: '11.00' },
        { purchased_at: '2026-05-08', quantity: -2, unit_price_eur: '5.00' },
        { purchased_at: '2026-05-08', quantity: 2, unit_price_eur: 'oops' },
      ],
      new Date(2026, 4, 8, 12, 0, 0)
    )

    expect(totals.day).toBe(16)
    expect(totals.week).toBe(16)
    expect(totals.month).toBe(16)
    expect(totals.year).toBe(16)
    expect(totals.allTime).toBe(16)
  })
})

describe('getHostname', () => {
  it('parses and strips www', () => {
    expect(getHostname('https://www.example.com/path')).toBe('example.com')
    expect(getHostname('https://foo.bar.example.com')).toBe('foo.bar.example.com')
  })

  it('returns null for null or invalid URL', () => {
    expect(getHostname(null)).toBeNull()
    expect(getHostname('not-a-url')).toBeNull()
  })

  it('returns null for unsupported schemes', () => {
    expect(getHostname('ftp://example.com/file.txt')).toBeNull()
  })
})

describe('getProductUrlLink', () => {
  it('returns normalized href and stripped hostname label', () => {
    expect(getProductUrlLink(' https://www.example.com/path?q=1 ')).toEqual({
      href: 'https://www.example.com/path?q=1',
      label: 'example.com',
    })
  })

  it('returns null for empty, invalid, or non-http protocols', () => {
    expect(getProductUrlLink('')).toBeNull()
    expect(getProductUrlLink('not-a-url')).toBeNull()
    expect(getProductUrlLink('mailto:test@example.com')).toBeNull()
  })
})

describe('getPurchaseDisplayName', () => {
  it('prefers item name over legacy name', () => {
    const purchase = {
      item: { name: 'Talisker 10' },
      legacy_name: 'Old Name',
    } as Purchase

    expect(getPurchaseDisplayName(purchase)).toBe('Talisker 10')
  })

  it('falls back to legacy name and then unnamed placeholder', () => {
    expect(getPurchaseDisplayName({ legacy_name: 'Fallback' } as Purchase)).toBe('Fallback')
    expect(getPurchaseDisplayName({ legacy_name: null } as Purchase)).toBe('(unnamed)')
  })
})

describe('comparePurchasesByRecency', () => {
  it('sorts by purchased_at desc then created_at desc', () => {
    const a = { purchased_at: '2026-05-08', created_at: '2026-05-08T10:00:00Z' } as Purchase
    const b = { purchased_at: '2026-05-07', created_at: '2026-05-07T09:00:00Z' } as Purchase
    const c = { purchased_at: '2026-05-08', created_at: '2026-05-08T12:00:00Z' } as Purchase

    const sorted = [a, b, c].sort(comparePurchasesByRecency)

    expect(sorted).toEqual([c, a, b])
  })
})
