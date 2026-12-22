import { storeSearchTerm } from '@/lib/scout/match'
import { SOURCES } from '@/lib/scout/sources'
import {
  isSameSmartAkcijaOffer,
  matchesSmartAkcijaProduct,
  smartakcijaPrototype,
  type SmartAkcijaOffer,
} from '@/lib/scout/sources/smartakcija'
import { toOffers } from '@/lib/scout/sources/http'
import type { Offer } from '@/lib/scout/types'

const products = [
  'Aperol 700 ml',
  'Campari 1 l',
  'Buffalo Trace 700 ml',
  'Jameson 700 ml',
  'Bacardi Carta Blanca 700 ml',
  'Coca-Cola 2 l',
  'Nikka from the Barrel 500 ml',
  'Monkey Shoulder Smokey Monkey 700 ml',
  'Hennessy VS 350 ml',
  'Courvoisier VS 350 ml',
  'Jägermeister 700 ml',
  'Cointreau 700 ml',
  'Glenmorangie Original 700 ml',
  'Hendrick’s Gin 700 ml',
  'Bulleit Bourbon 700 ml',
  'Maker’s Mark 700 ml',
  'St-Germain 700 ml',
  'Beefeater Gin 700 ml',
]

const focusRetailerIds = new Set(['vynoteka', 'epromo', 'gruste', 'aibe'])
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function matchingOffers(offers: Offer[], query: string): Offer[] {
  return offers.filter((offer) => matchesSmartAkcijaProduct(query, offer.title))
}

function exactProductAndChannelMatch(smart: SmartAkcijaOffer, offer: Offer, query: string): boolean {
  return matchingOffers([offer], query).length > 0 && isSameSmartAkcijaOffer(smart, offer)
}

describe('live SmartAkcija supplemental-source evaluation', () => {
  const enabled = process.env.SMARTAKCIJA_PROTOTYPE === '1'
  ;(enabled ? it : it.skip)('compares 18 products against existing Boozer Scout sources', async () => {
    const records: {
      query: string
      smartOffers: Awaited<ReturnType<typeof smartakcijaPrototype.search>>['offers']
      rejected: Awaited<ReturnType<typeof smartakcijaPrototype.search>>['rejected']
      baseline: Offer[]
      requestCount: number
      durationMs: number
    }[] = []
    let adapterCalls = 0

    for (const query of products) {
      const smart = await smartakcijaPrototype.search(query, AbortSignal.timeout(25_000))
      const baseResults = await Promise.all(
        SOURCES.map(async (source) => {
          adapterCalls += 1
          try {
            return toOffers(await source.search(storeSearchTerm(query), AbortSignal.timeout(20_000)))
          } catch (error) {
            console.warn(`Existing source ${source.id} failed for "${query}": ${String(error)}`)
            return []
          }
        }),
      )
      const baseline = matchingOffers(baseResults.flat(), query)
      records.push({
        query,
        smartOffers: smart.offers,
        rejected: smart.rejected,
        baseline,
        requestCount: smart.requestCount,
        durationMs: smart.durationMs,
      })
      console.log(
        `${query}: SmartAkcija ${smart.offers.length} trusted / ${smart.rejected.length} rejected, ` +
          `${smart.requestCount} requests, ${smart.durationMs} ms; Boozer ${baseline.length} exact-size offers`,
      )
      await delay(1_500)
    }

    const trusted = records.flatMap((record) => record.smartOffers)
    const rejected = records.flatMap((record) => record.rejected)
    const duplicates = trusted.filter((smart) =>
      records.some((record) => record.smartOffers.includes(smart) &&
        record.baseline.some((offer) => exactProductAndChannelMatch(smart, offer, record.query))),
    )
    const familyOverlaps = trusted.filter((smart) =>
      !duplicates.includes(smart) &&
      records.some((record) =>
        record.smartOffers.includes(smart) &&
        record.baseline.some(
          (offer) =>
            offer.storeId === smart.storeId &&
            offer.channel === smart.channel &&
            offer.volumeL === smart.volumeL &&
            offer.packCount === smart.packCount &&
            matchesSmartAkcijaProduct(record.query, offer.title),
        ),
      ),
    )
    const incremental = trusted.filter(
      (offer) => !duplicates.includes(offer) && !familyOverlaps.includes(offer),
    )
    const cheaper = records.flatMap((record) => {
      const comparable = record.baseline.filter(
        (offer) => offer.channel === 'online' && matchingOffers([offer], record.query).length > 0,
      )
      if (comparable.length === 0) return []
      const cheapest = comparable.reduce((best, offer) => (offer.price < best.price ? offer : best))
      return record.smartOffers
        .filter((offer) => offer.channel === 'online' && offer.price < cheapest.price)
        .map((offer) => ({ offer, cheaperThan: cheapest }))
    })
    const uniqueCoverage = new Set(
      incremental.map((offer) => `${offer.storeId}|${offer.ean ?? offer.title}|${offer.volumeL}|${offer.packCount}|${offer.channel}`),
    )
    const focusCoverage = new Set(
      incremental
        .filter((offer) => focusRetailerIds.has(offer.storeId))
        .map((offer) => `${offer.storeId}|${offer.ean ?? offer.title}|${offer.volumeL}|${offer.packCount}|${offer.channel}`),
    )
    const byReason = rejected.flatMap((offer) => offer.rejectionReasons).reduce<Record<string, number>>((counts, reason) => {
      counts[reason] = (counts[reason] ?? 0) + 1
      return counts
    }, {})
    const sortedLatencies = records.map((record) => record.durationMs).sort((a, b) => a - b)
    const p95Index = Math.max(0, Math.ceil(sortedLatencies.length * 0.95) - 1)

    console.log(
      'SMARTAKCIJA_PROTOTYPE_REPORT ' +
        JSON.stringify({
          products: records.length,
          smartakciaRequests: records.reduce((sum, record) => sum + record.requestCount, 0),
          existingSourceAdapterCalls: adapterCalls,
          totalSmartOffers: trusted.length + rejected.length,
          freshTrustedOffers: trusted.length,
          trustedPromotionalOffers: trusted.filter((offer) => offer.promotional).length,
          trustedNonPromotionalOffers: trusted.filter((offer) => !offer.promotional).length,
          incrementalRetailerSkuOffers: uniqueCoverage.size,
          focusRetailerSkuOffers: focusCoverage.size,
          exactDuplicateOffers: duplicates.length,
          probableRetailerProductOverlaps: familyOverlaps.length,
          rejectedStaleOffers: byReason.stale ?? 0,
          rejectedUndatedOffers: byReason.undated ?? 0,
          unknownChannelOffers: [...trusted, ...rejected].filter((offer) => offer.channel === 'unknown').length,
          cheaperKnownChannelOffers: cheaper.length,
          excludedRetailerOffers: byReason['excluded-retailer'] ?? 0,
          rejectionReasons: byReason,
          medianLatencyMs: sortedLatencies[Math.floor(sortedLatencies.length / 2)] ?? 0,
          p95LatencyMs: sortedLatencies[p95Index] ?? 0,
          retailers: [...new Set(trusted.map((offer) => offer.storeName))].sort(),
          offerExamples: incremental.slice(0, 12).map((offer) => ({
            title: offer.title,
            retailer: offer.storeName,
            price: offer.price,
            volumeL: offer.volumeL,
            channel: offer.channel,
            observedAt: offer.observedAt,
            validUntil: offer.validUntil,
            retailerUrl: offer.retailerUrl,
            provenanceUrl: offer.provenanceUrl,
          })),
          cheaperExamples: cheaper.slice(0, 12).map(({ offer, cheaperThan }) => ({
            title: offer.title,
            retailer: offer.storeName,
            price: offer.price,
            volumeL: offer.volumeL,
            channel: offer.channel,
            comparedWith: cheaperThan.storeName,
            existingPrice: cheaperThan.price,
          })),
        }),
    )
    expect(records).toHaveLength(18)
  }, 600_000)
})
