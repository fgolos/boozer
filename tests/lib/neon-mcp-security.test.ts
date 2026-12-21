import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'
import { allowedOrigin, DEV_ISSUER, resolveTarget, verifyToken } from '@/lib/mcp/security'
import { PURCHASE_APP_ORIGINS } from '@/lib/mcp/purchase-links'

const owner = '11111111-1111-4111-8111-111111111111'
const session = '22222222-2222-4222-8222-222222222222'
const resource = 'http://localhost:3434/api/mcp'
const target = resolveTarget({ BOOZER_MCP_ENV: 'dev', NEON_AUTH_BASE_URL: DEV_ISSUER, BOOZER_MCP_RESOURCE_URL: resource })!
let privateKey: CryptoKey
let key: ReturnType<typeof createLocalJWKSet>

beforeAll(async () => {
  const pair = await generateKeyPair('EdDSA')
  privateKey = pair.privateKey
  key = createLocalJWKSet({ keys: [await exportJWK(pair.publicKey)] })
})

async function token(overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({
    iss: DEV_ISSUER, aud: [resource, DEV_ISSUER + '/oauth2/userinfo'], sub: owner,
    client_id: 'registered-client', sid: session, scope: 'openid offline_access',
    iat: now, exp: now + 3600, ...overrides,
  }).setProtectedHeader({ alg: 'EdDSA' }).sign(privateKey)
}

describe('Neon MCP security', () => {
  it('accepts a signed owner session and an audience containing the resource', async () => {
    expect(await verifyToken(await token(), target, key)).toEqual({ owner, client: 'registered-client', session })
  })

  it('rejects tokens for another branch or resource even with the same signing key', async () => {
    await expect(verifyToken(await token({ iss: DEV_ISSUER + '-other' }), target, key)).rejects.toThrow()
    await expect(verifyToken(await token({ aud: 'https://other.invalid/api/mcp' }), target, key)).rejects.toThrow()
  })

  it('rejects expired, unscoped, sessionless, or excessively long-lived tokens', async () => {
    const now = Math.floor(Date.now() / 1000)
    await expect(verifyToken(await token({ exp: now - 1 }), target, key)).rejects.toThrow()
    expect(await verifyToken(await token({ scope: 'profile' }), target, key)).toBeNull()
    expect(await verifyToken(await token({ sid: undefined }), target, key)).toBeNull()
    expect(await verifyToken(await token({ exp: now + 7200 }), target, key)).toBeNull()
  })

  it('never enables DEV in production or accepts the DEV issuer for PROD', () => {
    expect(resolveTarget({ BOOZER_MCP_ENV: 'dev', NEON_AUTH_BASE_URL: DEV_ISSUER, BOOZER_MCP_RESOURCE_URL: resource, VERCEL_ENV: 'production' })).toBeNull()
    expect(resolveTarget({ BOOZER_MCP_ENV: 'prod', NEON_AUTH_BASE_URL: DEV_ISSUER, BOOZER_MCP_RESOURCE_URL: resource, VERCEL_ENV: 'production', BOOZER_MCP_PROD_ENABLED: 'true' })).toBeNull()
  })

  it('rejects a Production MCP resource in a Preview', () => {
    const preview = { BOOZER_MCP_ENV: 'dev', NEON_AUTH_BASE_URL: DEV_ISSUER, VERCEL_ENV: 'preview' }
    expect(resolveTarget({ ...preview, BOOZER_MCP_RESOURCE_URL: `${PURCHASE_APP_ORIGINS.prod}/api/mcp` })).toBeNull()
    expect(resolveTarget({ ...preview, BOOZER_MCP_RESOURCE_URL: `${PURCHASE_APP_ORIGINS.dev}/api/mcp` })).not.toBeNull()
    const localBuild = { BOOZER_MCP_ENV: 'dev', NEON_AUTH_BASE_URL: DEV_ISSUER, NODE_ENV: 'production' }
    expect(resolveTarget({ ...localBuild, BOOZER_MCP_RESOURCE_URL: `${PURCHASE_APP_ORIGINS.prod}/api/mcp` })).toBeNull()
    expect(resolveTarget({ ...localBuild, BOOZER_MCP_RESOURCE_URL: resource })).not.toBeNull()
  })

  it('only accepts the endpoint and ChatGPT origins', () => {
    expect(allowedOrigin(null, target)).toBe(true)
    expect(allowedOrigin('https://chatgpt.com', target)).toBe(true)
    expect(allowedOrigin(target.url, target)).toBe(true)
    expect(allowedOrigin('https://evil.example', target)).toBe(false)
    expect(allowedOrigin('null', target)).toBe(false)
  })
})
