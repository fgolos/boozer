import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { proxy } from '@/proxy'
import { DEV_DATA_API_URL } from '@/lib/neon/data-api'
import { DEV_ISSUER } from '@/lib/mcp/security'
import { PURCHASE_APP_ORIGINS } from '@/lib/mcp/purchase-links'

const { middleware } = vi.hoisted(() => ({ middleware: vi.fn(() => vi.fn(() => 'authenticated')) }))
vi.mock('@/lib/neon/auth-server', () => ({ getNeonAuth: () => ({ middleware }) }))

afterEach(() => {
  vi.resetAllMocks()
  middleware.mockImplementation(() => vi.fn(() => 'authenticated'))
  vi.unstubAllEnvs()
})

describe('Preview configuration', () => {
  function configurePreview() {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VERCEL_ENV', 'preview')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview')
    vi.stubEnv('NEON_DATA_API_URL', DEV_DATA_API_URL)
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', DEV_DATA_API_URL)
    vi.stubEnv('NEON_AUTH_BASE_URL', DEV_ISSUER)
    vi.stubEnv('BOOZER_MCP_ENV', 'dev')
    vi.stubEnv('BOOZER_MCP_RESOURCE_URL', `${PURCHASE_APP_ORIGINS.dev}/api/mcp`)
    vi.stubEnv('BOOZER_MCP_PROD_ENABLED', undefined)
    vi.stubEnv('NEON_MCP_DATABASE_URL', undefined)
  }

  it('rejects mismatched server or browser Data API settings before authentication', async () => {
    configurePreview()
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
    configurePreview()
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'production')
    await expect(proxy(new NextRequest('https://preview.example/'))).rejects.toThrow('Preview deployment environment is not configured for the browser')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', undefined)
    await expect(proxy(new NextRequest('https://preview.example/'))).rejects.toThrow('Preview deployment environment is not configured for the browser')
    expect(middleware).not.toHaveBeenCalled()
  })

  it('rejects production Auth or MCP settings before authentication', async () => {
    configurePreview()
    const request = new NextRequest('https://preview.example/')
    vi.stubEnv('NEON_AUTH_BASE_URL', 'https://prod.neon.example/auth')
    await expect(proxy(request)).rejects.toThrow('Non-production deployment must use the DEV Neon Auth issuer')
    vi.stubEnv('NEON_AUTH_BASE_URL', DEV_ISSUER)
    vi.stubEnv('BOOZER_MCP_ENV', 'prod')
    await expect(proxy(request)).rejects.toThrow('Non-production deployment must use DEV MCP configuration')
    vi.stubEnv('BOOZER_MCP_ENV', 'dev')
    vi.stubEnv('BOOZER_MCP_RESOURCE_URL', `${PURCHASE_APP_ORIGINS.prod}/api/mcp`)
    await expect(proxy(request)).rejects.toThrow('Non-production deployment must use DEV MCP configuration')
    vi.stubEnv('BOOZER_MCP_RESOURCE_URL', `${PURCHASE_APP_ORIGINS.dev}/api/mcp`)
    vi.stubEnv('BOOZER_MCP_PROD_ENABLED', 'true')
    await expect(proxy(request)).rejects.toThrow('Non-production deployment must use DEV MCP configuration')
    expect(middleware).not.toHaveBeenCalled()
  })

  it('rejects a gateway connection to another Neon endpoint without exposing it', async () => {
    configurePreview()
    const request = new NextRequest('https://preview.example/')
    vi.stubEnv('NEON_MCP_DATABASE_URL', 'postgresql://user:secret@prod.example/database')
    await expect(proxy(request)).rejects.toThrow('Non-production deployment must use the DEV MCP database endpoint')
    vi.stubEnv('NEON_MCP_DATABASE_URL', 'not-a-database-url')
    await expect(proxy(request)).rejects.toThrow('Non-production deployment must use the DEV MCP database endpoint')
    expect(middleware).not.toHaveBeenCalled()
    vi.stubEnv('NEON_MCP_DATABASE_URL', 'postgresql://user:secret@ep-plain-credit-bgvmb85k-pooler.c-9.eu-central-1.aws.neon.tech/database')
    await expect(proxy(request)).resolves.toBe('authenticated')
    vi.stubEnv('NEON_MCP_DATABASE_URL', 'postgresql://user:secret@ep-plain-credit-bgvmb85k.c-9.eu-central-1.aws.neon.tech/database')
    await expect(proxy(request)).resolves.toBe('authenticated')
  })

  it('rejects mismatched deployment and Node environments', async () => {
    configurePreview()
    const request = new NextRequest('https://preview.example/')
    vi.stubEnv('NODE_ENV', 'development')
    await expect(proxy(request)).rejects.toThrow('Vercel and Node environments are inconsistent')
    vi.stubEnv('VERCEL_ENV', 'production')
    await expect(proxy(request)).rejects.toThrow('Vercel and Node environments are inconsistent')
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VERCEL_ENV', 'development')
    await expect(proxy(request)).rejects.toThrow('Vercel and Node environments are inconsistent')
    vi.stubEnv('VERCEL_ENV', 'unknown')
    await expect(proxy(request)).rejects.toThrow('Vercel and Node environments are inconsistent')
    expect(middleware).not.toHaveBeenCalled()
  })

  it('allows ordinary local development and consistently configured Production', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('VERCEL_ENV', undefined)
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', undefined)
    await expect(proxy(new NextRequest('http://localhost:3000/'))).resolves.toBe('authenticated')

    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'production')
    vi.stubEnv('NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', 'https://prod.neon.example/rest/v1')
    await expect(proxy(new NextRequest('https://production.example/'))).resolves.toBe('authenticated')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'preview')
    await expect(proxy(new NextRequest('https://production.example/'))).rejects.toThrow('deployment environment')
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', 'production')
    vi.stubEnv('NEXT_PUBLIC_NEON_DATA_API_URL', 'https://other.neon.example/rest/v1')
    await expect(proxy(new NextRequest('https://production.example/'))).resolves.toBe('authenticated')
  })

  it('requires DEV configuration in local production builds without Vercel settings', async () => {
    configurePreview()
    vi.stubEnv('VERCEL_ENV', undefined)
    vi.stubEnv('NEXT_PUBLIC_VERCEL_ENV', undefined)
    vi.stubEnv('BOOZER_MCP_RESOURCE_URL', 'http://localhost:3434/api/mcp')
    const request = new NextRequest('http://localhost:3000/')
    await expect(proxy(request)).resolves.toBe('authenticated')
    vi.stubEnv('NEON_AUTH_BASE_URL', 'https://prod.neon.example/auth')
    await expect(proxy(request)).rejects.toThrow('Non-production deployment must use the DEV Neon Auth issuer')
  })
})
