import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClient } from '@/lib/neon/client'
import { DEV_DATA_API_URL } from '@/lib/neon/data-api'

const { createNeonClient } = vi.hoisted(() => ({ createNeonClient: vi.fn() }))
vi.mock('@neon/auth/next', () => ({ createAuthClient: () => ({ token: vi.fn() }) }))
vi.mock('@neon/neon-js', () => ({ createClient: createNeonClient }))

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
})

describe('Neon browser access', () => {
  it('only uses the DEV Data API in a Preview', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview')
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    expect(() => createClient()).toThrow('Non-production deployment must use the DEV Neon Data API')
    expect(createNeonClient).not.toHaveBeenCalled()
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', DEV_DATA_API_URL)
    createClient()
    expect(createNeonClient).toHaveBeenCalledOnce()
  })

  it('fails closed if the deployment environment is missing in a production build', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', undefined)
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    expect(() => createClient()).toThrow('Non-production deployment must use the DEV Neon Data API')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'production')
    expect(() => createClient()).not.toThrow()
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', undefined)
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', DEV_DATA_API_URL)
    expect(() => createClient()).not.toThrow()
  })

  it('rejects a Production deployment label in a development runtime', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    expect(() => createClient()).toThrow('Vercel and Node environments are inconsistent')
    expect(createNeonClient).not.toHaveBeenCalled()
  })
})
