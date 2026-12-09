import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CopyPurchaseLink from '@/components/CopyPurchaseLink'
import { PURCHASE_APP_ORIGINS } from '@/lib/mcp/purchase-links'

const id = '12345678-1234-1234-1234-123456789abc'
const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor)
  else Reflect.deleteProperty(navigator, 'clipboard')
})
describe('Copy purchase link', () => {
  it('copies a canonical Production URL', async () => {
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    vi.stubEnv('NEXT_PUBLIC_NEON_PROD_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {writeText} })
    render(<CopyPurchaseLink id={id} />)
    fireEvent.click(screen.getByRole('button', {name: 'Copy purchase link'}))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(PURCHASE_APP_ORIGINS.prod + '/purchases/' + id + '/edit'))
    expect(await screen.findByText('Copied')).toBeTruthy()
  })
  it('offers a manual DEV copy fallback when clipboard is denied', async () => {
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', 'https://ep-plain-credit-bgvmb85k.apirest.c-9.eu-central-1.aws.neon.tech/neondb/rest/v1')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {writeText: vi.fn().mockRejectedValue(new Error('denied'))} })
    render(<CopyPurchaseLink id={id} />)
    fireEvent.click(screen.getByRole('button', {name: 'Copy purchase link'}))
    expect((await screen.findByRole('textbox', {name: 'Purchase link'}) as HTMLInputElement).value).toBe(PURCHASE_APP_ORIGINS.dev + '/purchases/' + id + '/edit')
  })
})
