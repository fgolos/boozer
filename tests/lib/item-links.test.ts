import { describe, expect, it } from 'vitest'
import { normalizeItemLink } from '@/lib/item-links'
describe('normalizeItemLink', () => {
  it('allows missing and direct HTTP(S) links', () => {
    expect(normalizeItemLink(' ')).toBeNull()
    expect(normalizeItemLink(' https://example.com/products/foo ')).toBe('https://example.com/products/foo')
  })
  it('rejects credentials, homepage and non-http links', () => {
    for (const url of ['https://x@y.com/product', 'https://example.com/', 'javascript:alert(1)']) expect(() => normalizeItemLink(url)).toThrow()
  })
  it('only accepts direct Difford product cards', () => {
    expect(normalizeItemLink('https://www.diffordsguide.com/beer-wine-spirits/123/foo', true)).toContain('/123/foo')
    for (const url of ['https://diffordsguide.com.evil.example/beer-wine-spirits/123/foo','https://www.diffordsguide.com/cocktails/recipe/123/foo','https://diffords.shop/products/foo']) expect(() => normalizeItemLink(url, true)).toThrow()
  })
})
