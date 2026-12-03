import { describe, expect, it } from 'vitest'
import { callbackMatches } from '../../app/auth/mcp-consent/redirect-check'
import { validMcpClaims, resolveTarget, DEV_URL, PROD_URL } from '../../supabase/functions/boozer-mcp/security'

describe('MCP consent callback', () => {
  const callback='https://chatgpt.com/connector_platform_oauth_redirect'
  it('only accepts the exact registered ChatGPT path', () => {
    expect(callbackMatches(callback+'?code=x&state=y',callback)).toBe(true)
    for (const bad of ['https://evil.example/connector_platform_oauth_redirect','https://chatgpt.com.evil.example/connector_platform_oauth_redirect','https://chatgpt.com/other','https://chatgpt.com@evil.example/connector_platform_oauth_redirect',callback+'#token']) expect(callbackMatches(bad,callback)).toBe(false)
  })
})
describe('MCP claims before database binding check', () => {
  const dev=resolveTarget(DEV_URL,false)!
  const prod=resolveTarget(PROD_URL,true)!
  const claims={ iss:dev.issuer, aud:dev.resource, sub:'11111111-1111-4111-8111-111111111111', client_id:'22222222-2222-4222-8222-222222222222', role:'authenticated', is_anonymous:false, boozer_mcp_access:'read_write',session_id:'33333333-3333-4333-8333-333333333333',exp:Math.floor(Date.now()/1000)+60 }
  it('requires signed OAuth claim shape and resource', () => {
    expect(validMcpClaims(claims,dev)).toBe(true)
    expect(validMcpClaims({...claims,client_id:undefined},dev)).toBe(false)
    expect(validMcpClaims({...claims,aud:'authenticated'},dev)).toBe(false)
    expect(validMcpClaims({...claims,sub:'invalid'},dev)).toBe(false)
    expect(validMcpClaims(claims,prod)).toBe(false)
  })
})
