import { formatVolume, normalizeText, parseAbv, parsePrice, parseSize } from '@/lib/scout/normalize'

describe('parseSize', () => {
  it.each([
    ['Biteris CAMPARI APERITIF, 25% ,1l', 1, 1],
    ['Kartaus sk.spirit.gėr.CAMPARI, 25 %, 0,7 l', 0.7, 1],
    ['Kartaus skonio spiritinis gėrimas CAMPARI 25%, 700 ml', 0.7, 1],
    ['Campari Bitter 25% Vol. 3l dovanų dėžutėje su piltuvu', 3, 1],
    ['CAMPARI Bitter 1L (25%)', 1, 1],
    ['Chivas Regal Extra 13 YO 0,7L 40%', 0.7, 1],
    ['Lillet Blanc 75cl', 0.75, 1],
    ['Schweppes Tonic 6x0,33 l', 0.33, 6],
    ['Fever-Tree tonic 4 x 200 ml', 0.2, 4],
    ['Toniks 0.25L x 24', 0.25, 24],
  ])('%s', (title, volumeL, packCount) => {
    expect(parseSize(title)).toEqual({ volumeL, packCount })
  })

  it('returns null when no size is present', () => {
    expect(parseSize('Likeris Campari Bitter Mini')).toBeNull()
  })

  it('does not treat words starting with l as litres', () => {
    expect(parseSize('Gin 5 limonai')).toBeNull()
  })
})

describe('parseAbv', () => {
  it('reads percentages', () => {
    expect(parseAbv('Campari 25% 1L')).toBe(25)
    expect(parseAbv('Vermutas 14,8 %')).toBe(14.8)
    expect(parseAbv('Campari 1L')).toBeNull()
  })
})

describe('parsePrice', () => {
  it('handles euro formats', () => {
    expect(parsePrice(' 23.99 € ')).toBe(23.99)
    expect(parsePrice('30,69 €')).toBe(30.69)
    expect(parsePrice('€\u00a012')).toBe(12)
    expect(parsePrice('')).toBeNull()
  })
})

describe('normalizeText / formatVolume', () => {
  it('strips diacritics', () => {
    expect(normalizeText('Gėrimas ŠALTAS')).toBe('gerimas saltas')
  })
  it('formats volumes', () => {
    expect(formatVolume(0.7)).toBe('700 ml')
    expect(formatVolume(1)).toBe('1 L')
    expect(formatVolume(0.33, 6)).toBe('6×330 ml')
    expect(formatVolume(null)).toBe('?')
  })
})
