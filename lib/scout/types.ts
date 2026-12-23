export type Channel = 'online' | 'offline'

/**
 * How trustworthy `inStock` is:
 * - `reported`: the listing carried an explicit availability signal.
 * - `inferred`: the source has no availability signal (or the offer is derived from another channel), so `inStock`
 *   is an assumption. Never read it as confirmed stock at a local branch.
 * - `unknown`: the listing should carry an availability signal but it was missing; `inStock` is false by default.
 */
export type StockEvidence = 'reported' | 'inferred' | 'unknown'

export type Offer = {
  storeId: string
  storeName: string
  sourceId: string
  title: string
  url: string | null
  urlKind?: 'product' | 'search' | 'website'
  imageUrl: string | null
  price: number
  regularPrice: number | null
  volumeL: number | null
  packCount: number
  abv: number | null
  inStock: boolean
  stockEvidence: StockEvidence
  channel: Channel
  updatedAt: string | null
  originalChannel?: Channel
  shelfPriceEstimate?: boolean
  provenanceUrl?: string
  validUntil?: string | null
  promotional?: boolean
  shelfPriceEstimateEligible?: boolean
  ean?: string | null
  /** Source-native product identifier (e.g. a Pricelio product UUID), used for health-check identity. */
  sourceProductId?: string
}

export type PickupLocation = {
  city: string
  /** Street address when there is a single pickup point in the city. */
  address?: string
  /** Number of pickup points when there are many (e.g. a chain's stores). */
  count?: number
}

export type PickupPolicy = {
  fee: number
  minOrder: number | null
  locations: PickupLocation[]
  listUrl?: string
}

export type ShippingPolicy = {
  deliveryFee: number | null
  freeOver: number | null
  minOrder: number | null
  smallBasket?: { under: number; fee: number }
  /** `deliveryFee` is the usual slot price; the actual fee depends on the chosen delivery slot. */
  deliveryFeeVaries?: boolean
  /** Charges the retailer adds at checkout that this policy cannot price (e.g. packaging). */
  unpricedExtras?: string[]
  pickup?: PickupPolicy
  notes?: string
  source?: string
}

export type StoreInfo = {
  id: string
  name: string
  homepage: string
  searchUrl?: (query: string) => string
  shipping: ShippingPolicy
  channels: Channel[]
  /** Walk-in shop cities for a retailer without click & collect; otherwise its pickup points are its shops. */
  shops?: PickupLocation[]
}

export type SourceStatus = 'pending' | 'ok' | 'error'

/** Why a source search failed; `access` means the retailer refused or challenged the request (blocked). */
export type SourceFailureKind = 'access' | 'http' | 'format' | 'structure' | 'timeout' | 'transport' | 'parser' | 'unknown'

export type SourceResult = {
  sourceId: string
  sourceName: string
  status: Exclude<SourceStatus, 'pending'>
  offers: Offer[]
  error?: string
  /** Set with `error`. */
  errorKind?: SourceFailureKind
  /** Set when the result is degraded but not an error (e.g. a proxy fallback kicked in). */
  warning?: string
  /** Matching products may be missing from `offers`; zero matches are then not conclusive. */
  incomplete?: boolean
  cached: boolean
  fetchedAt: string
  durationMs: number
}

export type SearchStreamEvent =
  | { type: 'start'; query: string; sources: { id: string; name: string }[] }
  | ({ type: 'source' } & SourceResult)
  | { type: 'done' }
