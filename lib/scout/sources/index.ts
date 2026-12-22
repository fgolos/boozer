import { amberdrinks } from './amberdrinks'
import { balticxl } from './balticxl'
import { drinkas } from './drinkas'
import { gerimas } from './gerimas'
import type { SourceAdapter } from './http'
import { pricelio } from './pricelio'
import { prike } from './prike'
import { rimi } from './rimi'
import { smartakcija } from './smartakcija'
import { vynomeka } from './vynomeka'
import { anereta, bottlery, winemaker } from './woocommerce'

export type { SourceAdapter }

export const SOURCES: SourceAdapter[] = [
  pricelio,
  rimi,
  drinkas,
  gerimas,
  anereta,
  bottlery,
  balticxl,
  amberdrinks,
  prike,
  winemaker,
  smartakcija,
  vynomeka,
]
