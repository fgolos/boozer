// @vitest-environment node
import https from 'node:https'
import type { Mock, MockInstance } from 'vitest'
import { POST } from '@/app/api/mcp/route'
import type * as Security from '@/lib/mcp/security'
import { DEV_ISSUER } from '@/lib/mcp/security'

const mocks = vi.hoisted(() => ({ verifyToken: vi.fn(), rpc: vi.fn() }))

vi.mock('@/lib/mcp/security', async (importOriginal) => ({
  ...(await importOriginal<typeof Security>()),
  verifyToken: mocks.verifyToken,
}))
vi.mock('@/lib/mcp/gateway', () => ({ createGateway: () => ({ rpc: mocks.rpc }) }))

const resource = 'http://localhost:3434/api/mcp'
const call = (name: string, args: unknown, token: string | null = 'signed.token.value') => POST(new Request(resource, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
}))
const search = { queries: [{ query: 'Aperol' }], refresh: true }

let fetchMock: Mock
let httpsRequest: MockInstance
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('BOOZER_MCP_ENV', 'dev')
  vi.stubEnv('NEON_AUTH_BASE_URL', DEV_ISSUER)
  vi.stubEnv('BOOZER_MCP_RESOURCE_URL', resource)
  vi.stubEnv('NEON_MCP_DATABASE_URL', 'postgres://fixture.invalid/db')
  fetchMock = vi.fn().mockRejectedValue(new Error('unexpected retailer request'))
  vi.stubGlobal('fetch', fetchMock)
  httpsRequest = vi.spyOn(https, 'request').mockImplementation(() => {
    throw new Error('unexpected retailer request')
  })
  mocks.verifyToken.mockResolvedValue({ owner: 'owner', client: 'client', session: 'session' })
  mocks.rpc.mockResolvedValue({ data: { authorized: true, environment: 'dev' }, error: null })
})

afterEach(() => {
  httpsRequest.mockRestore()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('MCP route authorization for Scout tools', () => {
  it.each([
    ['no bearer token', () => undefined, null, 401],
    ['an invalid token', () => mocks.verifyToken.mockResolvedValue(null), 'signed.token.value', 401],
    ['a revoked client', () => mocks.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'denied' } }), 'signed.token.value', 401],
    ['an unauthorized owner', () => mocks.rpc.mockResolvedValue({ data: { authorized: false, environment: 'dev' }, error: null }), 'signed.token.value', 503],
    ['an access check for another environment', () => mocks.rpc.mockResolvedValue({ data: { authorized: true, environment: 'prod' }, error: null }), 'signed.token.value', 503],
  ])('denies %s before any retailer request', async (_case, arrange, token, status) => {
    arrange()
    const response = await call('search_offers', search, token)
    expect(response.status).toBe(status)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(httpsRequest).not.toHaveBeenCalled()
  })

  it('passes authorized calls through to the tools after the single access check', async () => {
    const response = await call('calculate_order_cost', { orders: [{ retailer_id: 'gerimas', subtotal_eur: 80, channel: 'delivery' }] })
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('\\"total_eur\\":80')
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc).toHaveBeenCalledWith('boozer_mcp_call', { p_tool: 'check_access', p_args: {} })
  })
})
