import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { expect, it } from 'vitest'
import { priceTierPalette } from '@/lib/ui/palette'

it('keeps the standalone price palette aligned with the app theme', () => {
  const require = createRequire(import.meta.url)
  const theme = readFileSync(join(dirname(require.resolve('tailwindcss/package.json')), 'theme.css'), 'utf8')
  const appCss = readFileSync('app/globals.css', 'utf8')

  for (const [tier, color] of Object.entries(priceTierPalette)) {
    const alias = appCss.match(new RegExp(`--color-price-${tier}: var\\((--[\\w-]+)\\);`))?.[1]
    expect(alias, `app token for ${tier}`).toBeDefined()
    expect(theme.match(new RegExp(`${alias}: ([^;]+);`))?.[1]).toBe(color)
  }
})
