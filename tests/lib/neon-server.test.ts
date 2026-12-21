import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClient, getUser } from '@/lib/neon/server'
import { DEV_DATA_API_URL } from '@/lib/neon/data-api'

const { getSession, token, createNeonClient } = vi.hoisted(() => ({
  getSession: vi.fn(),
  token: vi.fn(),
  createNeonClient: vi.fn((config: { dataApi: { getToken: () => Promise<string | null> } }) => config),
}))

vi.mock('@/lib/neon/auth-server', () => ({
  getNeonAuth: () => ({ getSession, token }),
}))
vi.mock('next/headers', () => ({ cookies: vi.fn() }))
vi.mock('@neon/neon-js', () => ({ createClient: createNeonClient }))

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
})

describe('Neon server access', () => {
  it('returns the authenticated user and fails on session errors', async () => {
    getSession.mockResolvedValueOnce({ data: { user: { id: 'owner' } }, error: null })
    expect(await getUser()).toEqual({ id: 'owner' })
    getSession.mockResolvedValueOnce({ data: null, error: { message: 'unavailable' } })
    await expect(getUser()).rejects.toThrow('Neon session failed: unavailable')
  })

  it('obtains a user token for each Data API request', async () => {
    vi.stubEnv('NEON_DATA_API_URL', 'https://example.invalid/rest/v1')
    token.mockResolvedValueOnce({ data: { token: 'first' }, error: null })
    token.mockResolvedValueOnce({ data: { token: 'second' }, error: null })
    createClient()
    const config = createNeonClient.mock.calls[0][0]
    expect(await config.dataApi.getToken()).toBe('first')
    expect(await config.dataApi.getToken()).toBe('second')
  })

  it('fails closed when no usable token is returned', async () => {
    vi.stubEnv('NEON_DATA_API_URL', 'https://example.invalid/rest/v1')
    token.mockResolvedValueOnce({ data: null, error: { message: 'unauthorized' } })
    createClient()
    const config = createNeonClient.mock.calls[0][0]
    await expect(config.dataApi.getToken()).rejects.toThrow('Neon token request returned no token')
  })

  it('only uses the DEV Data API in a Preview', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VERCEL_ENV', 'preview')
    vi.stubEnv('NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    expect(() => createClient()).toThrow('Non-production deployment must use the DEV Neon Data API')
    expect(createNeonClient).not.toHaveBeenCalled()
    vi.stubEnv('NEON_DATA_API_URL', DEV_DATA_API_URL)
    expect(() => createClient()).not.toThrow()
  })

  it('fails closed when the deployment environment is missing in a production build', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VERCEL_ENV', undefined)
    vi.stubEnv('NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    expect(() => createClient()).toThrow('Non-production deployment must use the DEV Neon Data API')
    vi.stubEnv('VERCEL_ENV', 'production')
    expect(() => createClient()).not.toThrow()
    vi.stubEnv('VERCEL_ENV', undefined)
    vi.stubEnv('NEON_DATA_API_URL', DEV_DATA_API_URL)
    expect(() => createClient()).not.toThrow()
  })

  it('rejects a Production deployment label in a development runtime', () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    expect(() => createClient()).toThrow('Vercel and Node environments are inconsistent')
    expect(createNeonClient).not.toHaveBeenCalled()
  })
})
