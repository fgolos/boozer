import { afterEach, describe, expect, it, vi } from 'vitest'
import { createClient, getUser } from '@/lib/neon/server'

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
})
