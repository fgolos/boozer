import type { Channel, ShippingPolicy, StoreInfo } from './types'

const enc = encodeURIComponent

// Shipping figures are hand-maintained (researched 2026-10). They rarely change but
// should be re-verified against `source` now and then. Fees are for home delivery in Vilnius.
export const STORES: Record<string, StoreInfo> = {
  drinkas: {
    id: 'drinkas',
    name: 'Drinkas',
    homepage: 'https://drinkas.lt',
    searchUrl: (q) => `https://drinkas.lt/index.php?route=product/search&search=${enc(q)}`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 4.99,
      freeOver: 300,
      minOrder: null,
      pickup: { fee: 0, minOrder: null, locations: [{ city: 'Kaunas', address: 'Žemaičių pl. 23' }] },
      notes: 'Courier LT-wide. Free pickup only at their Kaunas shop.',
      source: 'https://drinkas.lt/lt/pristatymo-informacija',
    },
  },
  gerimas: {
    id: 'gerimas',
    name: 'Gėrimas.lt',
    homepage: 'https://gerimas.lt',
    searchUrl: (q) => `https://gerimas.lt/search?q=${enc(q)}`,
    channels: ['online'],
    shipping: {
      deliveryFee: 4.99,
      freeOver: 80,
      minOrder: null,
      notes: 'Venipak courier to the door.',
      source: 'https://gerimas.lt/pages/standartinis-pristatymas',
    },
  },
  anereta: {
    id: 'anereta',
    name: 'Anereta',
    homepage: 'https://www.anereta.lt',
    searchUrl: (q) => `https://www.anereta.lt/?s=${enc(q)}&post_type=product`,
    channels: ['online'],
    shipping: {
      deliveryFee: 6,
      freeOver: 60,
      minOrder: null,
      notes: 'Courier or parcel locker, same fee.',
      source: 'https://www.anereta.lt/taisykles/',
    },
  },
  bottlery: {
    id: 'bottlery',
    name: 'Bottlery',
    homepage: 'https://bottlery.eu',
    searchUrl: (q) => `https://bottlery.eu/?s=${enc(q)}&post_type=product`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 5,
      freeOver: 60,
      minOrder: null,
      pickup: {
        fee: 0,
        minOrder: null,
        locations: [
          { city: 'Vilnius', count: 11 },
          { city: 'Kaunas', count: 4 },
          { city: 'Klaipėda' },
          { city: 'Palanga' },
        ],
        listUrl: 'https://bottlery.eu/parduotuves/',
      },
      notes: 'LT-wide courier delivery, 2–4 business days. The Nida shop is seasonal and is not included in active pickup cities.',
      source: 'https://bottlery.eu/prekiu-pristatymas/',
    },
  },
  balticxl: {
    id: 'balticxl',
    name: 'Baltic XL',
    homepage: 'https://www.balticxl.lt',
    searchUrl: (q) => `https://www.balticxl.lt/paieska?q=${enc(q)}`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: null,
      freeOver: 100,
      minOrder: 50,
      pickup: { fee: 0, minOrder: null, locations: [{ city: 'Vilnius', address: 'Pelesos g. 1 (Cash&Carry)' }] },
      notes: 'Assume web-listed prices are available for in-person purchases at the Vilnius Cash&Carry, with no added fee or minimum when driving to pick up. Online orders require €50 minimum; delivery fee under €100 is shown only at checkout.',
      source: 'https://www.balticxl.lt/pirkimo-salygos',
    },
  },
  rimi: {
    id: 'rimi',
    name: 'Rimi',
    homepage: 'https://www.rimi.lt/e-parduotuve',
    searchUrl: (q) => `https://www.rimi.lt/e-parduotuve/lt/paieska?query=${enc(q)}`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 3.99,
      deliveryFeeVaries: true,
      freeOver: 64.99,
      minOrder: 29.99,
      pickup: {
        fee: 0,
        minOrder: 19.99,
        locations: [
          { city: 'Vilnius', count: 30 },
          { city: 'Trakai', count: 1 },
          { city: 'Kaunas', count: 1 },
          { city: 'Klaipėda', count: 4 },
          { city: 'Šiauliai', count: 3 },
        ],
        listUrl: 'https://www.rimi.lt/e-parduotuve/lt/pristatymo-budai',
      },
      notes: 'Fee varies by slot (≈€3.99 assumed). Free in-store / Drive pickup from €19.99.',
      source: 'https://www.rimi.lt/e-parduotuve/lt/pristatymo-budai',
    },
  },
  maxima: {
    id: 'maxima',
    name: 'Maxima / Barbora',
    homepage: 'https://barbora.lt',
    searchUrl: (q) => `https://barbora.lt/paieska?q=${enc(q)}`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 2.49,
      deliveryFeeVaries: true,
      unpricedExtras: ['packaging'],
      freeOver: 69.99,
      minOrder: null,
      smallBasket: { under: 39.99, fee: 4 },
      pickup: {
        fee: 0,
        minOrder: null,
        locations: [{ city: 'Vilnius' }, { city: 'Kaunas' }, { city: 'Klaipėda' }],
        listUrl: 'https://barbora.lt/info/prekiu-pristatymas',
      },
      notes:
        'Vilnius courier €2.49 (€3.49 peak) + €4 small-basket fee under €39.99, plus packaging. Free Drive-in pickup in Vilnius, Kaunas and Klaipėda; check current locations and any basket minimum at checkout.',
      source: 'https://barbora.lt/info/prekiu-pristatymas',
    },
  },
  iki: {
    id: 'iki',
    name: 'Iki',
    homepage: 'https://www.lastmile.lt',
    searchUrl: (q) => `https://www.lastmile.lt/lt/search?q=${enc(q)}`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 2.79,
      deliveryFeeVaries: true,
      freeOver: 64.99,
      minOrder: 29.99,
      pickup: {
        fee: 0,
        minOrder: null,
        locations: [
          { city: 'Vilnius' },
          { city: 'Kaunas' },
          { city: 'Klaipėda' },
          { city: 'Šiauliai' },
          { city: 'Panevėžys' },
          { city: 'Trakai' },
          { city: 'Palanga' },
        ],
        listUrl: 'https://iki.lt/atsiemimas-parduotuveje/',
      },
      notes: 'Delivered by LastMile, €2.79–3.99 depending on slot. Free in-store pickup at participating IKI stores; check availability and basket minimum at checkout.',
      source: 'https://intercom.help/lastmile/lt/articles/6398007-kiek-kainuoja-prekiu-pristatymas',
    },
  },
  amberdrinks: {
    id: 'amberdrinks',
    name: 'Amber Drinks',
    homepage: 'https://www.amberdrinks.lt',
    searchUrl: (q) => `https://www.amberdrinks.lt/catalogsearch/result/?q=${enc(q)}`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 5,
      freeOver: 50,
      minOrder: null,
      pickup: {
        fee: 0,
        minOrder: null,
        locations: [{ city: 'Vilnius', address: 'Metalo g. 2B' }],
      },
      notes:
        'Walk-in purchases are preferred; website-listed prices are assumed to match in-store prices. Free online-order pickup at the Vilnius shop. ' +
        'Courier LT-wide; next business day in Vilnius. Skews whisky/vodka/wine/cocktail kits.',
      source: 'https://www.amberdrinks.lt/terms-and-conditions/',
    },
  },
  prike: {
    id: 'prike',
    name: 'Prike',
    homepage: 'https://prikeshop.lt',
    searchUrl: (q) => `https://prikeshop.lt/?s=${enc(q)}&post_type=product`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 5,
      freeOver: 60,
      minOrder: null,
      pickup: { fee: 0, minOrder: null, locations: [{ city: 'Vilnius' }] },
      notes:
        'Walk-in purchases and free pickup of online orders are available in Vilnius. Venipak courier LT-wide, business days 10:00–17:00 (18:00–20:00 slot in major cities). ' +
        'Wine-focused: one of the biggest Baltic premium beverage distributors, with a dedicated wine catalogue.',
      source: 'https://prikeshop.lt/lt/prekiu-pristatymas-2/',
    },
  },
  winemaker: {
    id: 'winemaker',
    name: 'Wine Maker',
    homepage: 'https://winemaker.lt',
    searchUrl: (q) => `https://winemaker.lt/?s=${enc(q)}&post_type=product`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 5,
      freeOver: 60,
      minOrder: null,
      pickup: { fee: 0, minOrder: null, locations: [{ city: 'Vilnius', address: 'Jeronimo Ralio g. 6' }] },
      notes: 'Courier LT-wide (not Curonian Spit), 1–3 business days. Free pickup at the Vilnius shop. Wine-focused gourmet shop.',
      source: 'https://winemaker.lt/mokejimai-ir-pristatymas/',
    },
  },
  // Vyno Meka (UAB "Mineraliniai vandenys ir alus") is a separate retailer from Vynoteka.
  vynomeka: {
    id: 'vynomeka',
    name: 'Vynomeka',
    homepage: 'https://www.vynomeka.lt',
    searchUrl: (q) => `https://www.vynomeka.lt/paieska?q=${enc(q)}`,
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 4.5,
      freeOver: 80,
      minOrder: null,
      pickup: {
        fee: 0,
        minOrder: null,
        locations: [
          { city: 'Vilnius', count: 2 },
          { city: 'Kaunas', address: 'Savanorių pr. 192A' },
          { city: 'Utena', address: 'Rašės g. 6' },
        ],
        listUrl: 'https://www.vynomeka.lt/kontaktai/parduotuves-vyno-meka',
      },
      notes:
        'Courier €4.50, 1–3 business days; free above €80; no minimum order (checked at checkout 2026-12-22). ' +
        'Free self-pickup at the Vyno Meka shops (Vilnius A. Goštauto g. 40B and Šiaurės g. 88, Kaunas, Utena). ' +
        'Search lists orderable products only; web prices are shelf-price estimates for walk-in purchases. Alcohol is sold to buyers aged 20+.',
      source: 'https://www.vynomeka.lt/pirkimo-taisykles/pirkimo-salygos',
    },
  },
  vynoteka: {
    id: 'vynoteka',
    name: 'Vynoteka',
    homepage: 'https://vynoteka.lt/eshop',
    channels: ['online', 'offline'],
    shipping: {
      deliveryFee: 2.99,
      freeOver: 50,
      minOrder: 15,
      pickup: {
        fee: 0,
        minOrder: 5,
        locations: [
          { city: 'Vilnius' },
          { city: 'Kaunas' },
          { city: 'Klaipėda' },
          { city: 'Šiauliai' },
          { city: 'Panevėžys' },
          { city: 'Alytus' },
          { city: 'Marijampolė' },
          { city: 'Druskininkai' },
          { city: 'Trakai' },
          { city: 'Elektrėnai' },
          { city: 'Molėtai' },
          { city: 'Palanga' },
          { city: 'Šilutė' },
          { city: 'Mažeikiai' },
          { city: 'Jonava' },
          { city: 'Utena' },
        ],
        listUrl: 'https://vynoteka.lt/eshop',
      },
      notes:
        'Free store pickup from €5; delivery €2.99 from €15 and free above €50. Vynoteka states that e-shop prices may differ from store prices and online products may not be available in every branch; web prices are shelf-price estimates only.',
      source: 'https://vynoteka.lt/eshop',
    },
  },
  epromo: {
    id: 'epromo',
    name: 'Promo Cash&Carry',
    homepage: 'https://epromo.lt',
    channels: ['offline'],
    shops: [{ city: 'Vilnius' }, { city: 'Kaunas' }, { city: 'Klaipėda' }, { city: 'Panevėžys' }, { city: 'Alytus' }],
    shipping: {
      deliveryFee: null,
      freeOver: null,
      minOrder: null,
      notes:
        'PROMO is modelled as a walk-in retailer with no online ordering, delivery or click & collect. SmartAkcija ePROMO online prices are treated as shelf-price estimates; ePROMO terms state online and store prices may differ.',
      source: 'https://epromo.lt/en/e-promo-terms-and-conditions',
    },
  },
}

const UNKNOWN_SHIPPING: ShippingPolicy = { deliveryFee: null, freeOver: null, minOrder: null }

export function storeIdFromName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Exact alternative IDs for maintained retailers: common short names and slugs of their display names
 * (e.g. promo-cash-carry). Exact matches only; anything else keeps its own ID.
 */
const RETAILER_ID_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  promo: 'epromo',
  barbora: 'maxima',
  ...Object.fromEntries(Object.values(STORES)
    .map((store) => [storeIdFromName(store.name), store.id])
    .filter(([slug, id]) => slug !== id && !STORES[slug])),
})

/** The maintained retailer ID for an exact alias, otherwise the ID unchanged. */
export function canonicalRetailerId(id: string): string {
  return Object.hasOwn(RETAILER_ID_ALIASES, id) ? RETAILER_ID_ALIASES[id] : id
}

export function getStore(id: string, fallbackName?: string, channel: Channel = 'offline'): StoreInfo {
  return (
    STORES[id] ?? {
      id,
      name: fallbackName ?? id,
      homepage: '',
      channels: [channel],
      shipping: UNKNOWN_SHIPPING,
    }
  )
}
