import { matchOffer, parseQuery, storeSearchTerm } from '@/lib/scout/match'

describe('parseQuery', () => {
  it('separates sizes from name tokens', () => {
    expect(parseQuery('Koskenkorva 1L')).toMatchObject({
      tokens: ['koskenkorva'], size: { volumeL: 1, packCount: 1 },
    })
  })
})

describe('storeSearchTerm', () => {
  it('drops sizes but keeps every name word', () => {
    expect(storeSearchTerm('Koskenkorva Vodka 1L')).toBe('Koskenkorva Vodka')
    expect(storeSearchTerm('Schweppes tonic 6x0,33 l')).toBe('Schweppes tonic')
    expect(storeSearchTerm('Lillet Blanc')).toBe('Lillet Blanc')
  })
})

describe('matchOffer', () => {
  it.each([
    'Degtinė GRADUS VODKA',
    'Degtinė KOSKENKORVA, 1 l',
    'Degtinė KOSKENKORVA, 40 %, 0,7l',
    'Campari Bitter 1L',
  ])('rejects titles missing any query word: %s', (title) => {
    expect(matchOffer(parseQuery('Koskenkorva Vodka'), title)).toBeNull()
  })

  it('requires all tokens regardless of order, case or accents', () => {
    expect(matchOffer(parseQuery('koskenkorva vodka'), 'VODKA KOSKENKORVA 1L')).toEqual({ score: 1, kind: 'exact' })
    expect(matchOffer(parseQuery('gerimas'), 'GĖRIMAS gaivus 1l')).not.toBeNull()
    expect(matchOffer(parseQuery('Campari'), 'Kartaus sk.spirit.gėr.CAMPARI, 25 %, 0,7 l')).not.toBeNull()
    expect(matchOffer(parseQuery('Lillet Blanc'), 'Lillet Rosé 0.75L')).toBeNull()
  })

  it('does not match token prefixes or concatenated fragments', () => {
    expect(matchOffer(parseQuery('Koskenkorva vodka'), 'Koskenkorva vodkas')).toBeNull()
    expect(matchOffer(parseQuery('Koskenkorva'), 'Kosken korva 1L')).toBeNull()
  })

  it('rejects queries without name tokens', () => {
    expect(matchOffer(parseQuery('1L'), 'Koskenkorva 1L')).toBeNull()
    expect(matchOffer(parseQuery(''), 'Koskenkorva 1L')).toBeNull()
  })

  it.each([
    'spritz', 'mini', 'nealkohol', 'non alcoholic', 'alcohol free', 'zero', '0%', 'kokteil', 'cocktail',
    'skardin', 'sirup', 'syrup', 'saldain', 'sokolad', 'ledai', 'rtd', 'mix', 'soda', 'mojito',
    'flavour', 'flavor',
  ])('does not classify by the former keyword: %s', (word) => {
    expect(matchOffer(parseQuery('Campari'), `Campari ${word} 1L`)).toEqual({ score: 1, kind: 'exact' })
  })

  it.each([
    'Koskenkorva Vodka 0.05L',
    'Koskenkorva Vodka 0.5L',
    'Koskenkorva Vodka 1L',
    'Koskenkorva Vodka 6x1L',
    'Koskenkorva Vodka',
  ])('accepts every size and pack for matching names: %s', (title) => {
    expect(matchOffer(parseQuery('Koskenkorva Vodka 1L'), title)).toEqual({ score: 1, kind: 'exact' })
  })
})
