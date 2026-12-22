import { storeSearchTerm } from '../match'
import type { SourceAdapter } from '../sources/http'
import { extractionOf, toOffers, warningOf, type ExtractionStats } from '../sources/http'
import { mapSmartAkcijaOffer, searchSmartAkcijaPrototype, toSmartAkcijaPayload } from '../sources/smartakcija'
import type { Offer } from '../types'

/** How a source identifies the approved reference product in its search output. */
export type IdentityKind = 'url' | 'pricelio-id' | 'rimi-code' | 'smartakcija-page'

export type SourceProfile = {
  adapterPath: string
  identity: IdentityKind
  /** Kind of link offers should carry: a product page, a retailer search page or a retailer offer link. */
  linkKind: 'product' | 'search' | 'retailer'
  /** Whether the source reports per-listing stock status. */
  availability: boolean
  limitations?: string
}

/** Source-specific identity and field limitations. Every registered source must have a profile. */
export const SOURCE_PROFILES: Record<string, SourceProfile> = {
  pricelio: {
    adapterPath: 'lib/scout/sources/pricelio.ts',
    identity: 'pricelio-id',
    linkKind: 'search',
    availability: false,
    limitations: 'Identity is the Pricelio product UUID; offer links are retailer search pages; no stock field.',
  },
  rimi: { adapterPath: 'lib/scout/sources/rimi.ts', identity: 'rimi-code', linkKind: 'product', availability: true },
  drinkas: { adapterPath: 'lib/scout/sources/drinkas.ts', identity: 'url', linkKind: 'product', availability: true },
  gerimas: { adapterPath: 'lib/scout/sources/gerimas.ts', identity: 'url', linkKind: 'product', availability: true },
  anereta: { adapterPath: 'lib/scout/sources/woocommerce.ts', identity: 'url', linkKind: 'product', availability: true },
  bottlery: { adapterPath: 'lib/scout/sources/woocommerce.ts', identity: 'url', linkKind: 'product', availability: true },
  balticxl: { adapterPath: 'lib/scout/sources/balticxl.ts', identity: 'url', linkKind: 'product', availability: true },
  amberdrinks: {
    adapterPath: 'lib/scout/sources/amberdrinks.ts',
    identity: 'url',
    linkKind: 'product',
    availability: false,
    limitations: 'Listing pages expose no reliable stock marker; the adapter assumes in stock.',
  },
  prike: { adapterPath: 'lib/scout/sources/prike.ts', identity: 'url', linkKind: 'product', availability: true },
  winemaker: { adapterPath: 'lib/scout/sources/woocommerce.ts', identity: 'url', linkKind: 'product', availability: true },
  smartakcija: {
    adapterPath: 'lib/scout/sources/smartakcija.ts',
    identity: 'smartakcija-page',
    linkKind: 'retailer',
    availability: true,
    limitations:
      'Identity is the SmartAkcija product page (provenance). Scout serves only trusted Vynoteka/Promo online offers, ' +
      'so a verified product may legitimately contribute no Scout offers; at most 4 product pages are read per query.',
  },
  vynomeka: {
    adapterPath: 'lib/scout/sources/vynomeka.ts',
    identity: 'url',
    linkKind: 'product',
    availability: true,
    limitations:
      'Search lists orderable products only, most expensive first; at most 4 pages (128 listings) are read per query.',
  },
}

/** An offer or parsed listing as seen by the health check. */
export type HealthCandidate = Pick<
  Offer,
  'title' | 'url' | 'urlKind' | 'price' | 'volumeL' | 'packCount' | 'inStock' | 'stockEvidence' | 'storeName' | 'sourceProductId' | 'provenanceUrl'
> & {
  /** False when the listing was parsed but Scout does not serve it (e.g. SmartAkcija trust/retailer filters). */
  served: boolean
  rejectionReasons?: string[]
}

export type ProbeResult = {
  /** Offers Scout would serve for the query. */
  offers: Offer[]
  /** Everything the pipeline extracted, used for identity checks. */
  candidates: HealthCandidate[]
  warning?: string
  extraction?: ExtractionStats
}

export type Probe = (source: SourceAdapter, query: string, signal: AbortSignal) => Promise<ProbeResult>

const candidateOf = (offer: Offer, served: boolean, rejectionReasons?: string[]): HealthCandidate => ({
  title: offer.title,
  url: offer.url,
  urlKind: offer.urlKind,
  price: offer.price,
  volumeL: offer.volumeL,
  packCount: offer.packCount,
  inStock: offer.inStock,
  stockEvidence: offer.stockEvidence,
  storeName: offer.storeName,
  ...(offer.sourceProductId ? { sourceProductId: offer.sourceProductId } : {}),
  ...(offer.provenanceUrl ? { provenanceUrl: offer.provenanceUrl } : {}),
  served,
  ...(rejectionReasons ? { rejectionReasons } : {}),
})

/** Calls the production adapter exactly as the search route does, but without the cache. */
export const adapterProbe: Probe = async (source, query, signal) => {
  const result = await source.search(storeSearchTerm(query), signal)
  const offers = toOffers(result)
  return {
    offers,
    candidates: offers.map((offer) => candidateOf(offer, true)),
    warning: warningOf(result),
    extraction: extractionOf(result),
  }
}

/** Runs SmartAkcija's production pipeline once and keeps parsed-but-filtered cards for identity checks. */
export const smartakcijaProbe: Probe = async (_source, query, signal) => {
  const result = await searchSmartAkcijaPrototype(storeSearchTerm(query), signal)
  const payload = toSmartAkcijaPayload(result)
  const candidates = [...result.offers, ...result.rejected].map((offer) => {
    const served = offer.trusted && mapSmartAkcijaOffer(offer) !== null
    return candidateOf({ ...offer, channel: 'online' }, served, offer.rejectionReasons)
  })
  return { offers: payload.offers, candidates, warning: payload.warning, extraction: payload.extraction }
}

export const PROBES: Record<string, Probe> = { smartakcija: smartakcijaProbe }
