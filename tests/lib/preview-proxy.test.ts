import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { proxy } from '@/proxy'
import { DEV_DATA_API_URL } from '@/lib/neon/data-api'

const { middleware } = vi.hoisted(() => ({ middleware: vi.fn(() => vi.fn(() => 'authenticated')) }))
vi.mock('@/lib/neon/auth-server', () => ({ getNeonAuth: () => ({ middleware }) }))

afterEach(() => {
  vi.resetAllMocks()
  middleware.mockImplementation(() => vi.fn(() => 'authenticated'))
  vi.unstubAllEnvs()
})

describe('Preview configuration', () => {
  it('rejects mismatched server or browser Data API settings before authentication', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview')
    vi.stubEnv('NEON_DATA_API_URL', DEV_DATA_API_URL)
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    const request = new NextRequest('https://preview.example/')
    await expect(proxy(request)).rejects.toThrow('Non-production deployment must use the DEV Neon Data API')
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', DEV_DATA_API_URL)
    vi.stubEnv('NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    await expect(proxy(request)).rejects.toThrow('Non-production deployment must use the DEV Neon Data API')
    expect(middleware).not.toHaveBeenCalled()
    vi.stubEnv('NEON_DATA_API_URL', DEV_DATA_API_URL)
    await expect(proxy(request)).resolves.toBe('authenticated')
  })

  it('rejects missing or inconsistent browser deployment environment', async () => {
    vi.stubEnv('VERCEL_ENV', 'preview')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'production')
    await expect(proxy(new NextRequest('https://preview.example/'))).rejects.toThrow('Preview deployment environment is not configured for the browser')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', undefined)
    await expect(proxy(new NextRequest('https://preview.example/'))).rejects.toThrow('Preview deployment environment is not configured for the browser')
    expect(middleware).not.toHaveBeenCalled()
  })
})
