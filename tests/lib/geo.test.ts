import { describe, expect, it } from 'vitest'
import { GEO_THRESHOLD_METRES, haversineDistance } from '@/lib/geo'

describe('haversineDistance', () => {
  it('returns 0 for the same coordinate', () => {
    const distance = haversineDistance(
      { lat: 53.3498, lng: -6.2603 },
      { lat: 53.3498, lng: -6.2603 }
    )

    expect(distance).toBe(0)
  })

  it('returns an expected approximate distance for known points', () => {
    const dublin = { lat: 53.3498, lng: -6.2603 }
    const galway = { lat: 53.2707, lng: -9.0568 }

    const distance = haversineDistance(dublin, galway)

    expect(distance).toBeGreaterThan(185_000)
    expect(distance).toBeLessThan(190_000)
  })

  it('handles antimeridian crossing correctly', () => {
    const distance = haversineDistance(
      { lat: 0, lng: 179.9 },
      { lat: 0, lng: -179.9 }
    )

    expect(distance).toBeGreaterThan(22_000)
    expect(distance).toBeLessThan(23_000)
  })
})

describe('GEO_THRESHOLD_METRES', () => {
  it('is set to 300m', () => {
    expect(GEO_THRESHOLD_METRES).toBe(300)
  })
})
