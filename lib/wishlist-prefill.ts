import { splitLinkifiedText } from '@/lib/linkified-text'

export function getLeadingWishlistPrice(line: string) {
  return line.match(/^\d+(?:[.,]\d{1,2})?\s?€(?=\s|$)/)?.[0]
}

export function wishlistPurchasePrefill(text: string, notes: string | null) {
  const urls = new Set(
    splitLinkifiedText(`${text}\n${notes ?? ''}`).filter((part) => part.isUrl).map((part) => part.text)
  )
  const candidate = urls.size === 1 ? URL.parse([...urls][0]) : null
  // Do not turn a retailer's homepage or a credential-bearing link into a product link.
  const productUrl = candidate && ['http:', 'https:'].includes(candidate.protocol) &&
    !candidate.username && !candidate.password && candidate.pathname !== '/'
    ? candidate.href : null
  const priceHint = notes?.split(/\r\n?|\n/).map(line => getLeadingWishlistPrice(line.trimStart())).find(Boolean) ?? null
  return { productUrl, priceHint }
}
