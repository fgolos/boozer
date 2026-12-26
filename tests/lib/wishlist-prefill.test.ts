import { expect, it } from 'vitest'
import { wishlistPurchasePrefill } from '@/lib/wishlist-prefill'

const product = 'https://example.com/products/rum'

it.each([
  ['no URL', 'Appleton Estate', null],
  ['one URL', `Appleton Estate\n${product}`, product],
  ['different URLs', `${product}\nhttps://shop.example.net/rum`, null],
  ['identical URLs', `${product}\n${product}`, product],
  ['retailer homepage only', 'https://example.com/', null],
])('prefills only one distinct product URL: %s', (_case, notes, expected) => {
  expect(wishlistPurchasePrefill('Rum', notes).productUrl).toBe(expected)
})

it('takes the displayed price from the start of the saved note, without inferring one from other numbers', () => {
  expect(wishlistPurchasePrefill('Rum', `33,99 € · Appleton Estate 700 mL\n${product}`).priceHint).toBe('33,99 €')
  expect(wishlistPurchasePrefill('Rum', 'Appleton Estate 700 mL · might cost 33,99 €').priceHint).toBeNull()
  expect(wishlistPurchasePrefill('Rum', 'My notes\r\n  27,95 € · Retailer\n30 € · Another').priceHint).toBe('27,95 €')
  expect(wishlistPurchasePrefill('Rum', null).priceHint).toBeNull()
})
