import { describe, expect, it } from 'vitest'
import { allowedCallback, callbackMatches } from '../../app/auth/mcp-consent/redirect-check'
import { DEV_ISSUER, resolveTarget as resolveNeonTarget } from '../../lib/mcp/security'

describe('MCP consent callback', () => {
  const callback='https://chatgpt.com/connector_platform_oauth_redirect'
  it('only accepts the exact registered ChatGPT path', () => {
    expect(callbackMatches(callback+'?code=x&state=y',callback)).toBe(true)
    for (const bad of ['https://evil.example/connector_platform_oauth_redirect','https://chatgpt.com.evil.example/connector_platform_oauth_redirect','https://chatgpt.com/other','https://chatgpt.com@evil.example/connector_platform_oauth_redirect',callback+'#token']) expect(callbackMatches(bad,callback)).toBe(false)
  })
  it('only permits loopback callbacks for a local DEV server', () => {
    const dev = resolveNeonTarget({ BOOZER_MCP_ENV: 'dev', NEON_AUTH_BASE_URL: DEV_ISSUER, BOOZER_MCP_RESOURCE_URL: 'http://localhost:3434/api/mcp' })!
    expect(allowedCallback(callback, dev)).toBe(true)
    expect(allowedCallback('http://127.0.0.1:3435/callback', dev)).toBe(true)
    expect(allowedCallback('http://localhost:3435/callback', dev, 'preview')).toBe(false)
    expect(allowedCallback('http://localhost:3435/callback?token=x', dev)).toBe(false)
    expect(allowedCallback('https://evil.example/callback', dev)).toBe(false)
    expect(allowedCallback('http://localhost.evil.example:3435/callback', dev)).toBe(false)
    expect(allowedCallback('http://localhost:3435/callback', { ...dev, environment: 'prod' })).toBe(false)
    expect(allowedCallback('http://localhost:3435/callback', { ...dev, url: 'https://dev.example' })).toBe(false)
  })
})
