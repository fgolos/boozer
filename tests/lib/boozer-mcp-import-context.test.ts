// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { makeHandler } from '@/lib/mcp/handler'
import { IMPORT_CONTEXT_SECTIONS, projectImportContext } from '@/lib/mcp/import-context'
import { DEV_ISSUER, resolveTarget } from '@/lib/mcp/security'

const target = resolveTarget({ BOOZER_MCP_ENV: 'dev', NEON_AUTH_BASE_URL: DEV_ISSUER, BOOZER_MCP_RESOURCE_URL: 'http://localhost:3434/api/mcp' })!
const context = {
  environment: 'dev', contract_version: 4,
  items: [{ id: 'i1', name: 'Synthetic Gin', category: 'Gin', manufacturer_url: null, diffords_url: null }],
  stores: [{ id: 's1', name: 'Synthetic Store', geo_lat: 54.7, geo_lng: 25.3 }],
  categories: ['Gin'],
  wishlist: [{ id: 'w1', text: 'Synthetic Vermouth', notes: null }],
  aliases: [],
  history: [{ id: 'p1', item_id: 'i1', item_name: 'Synthetic Gin', store_name: 'Synthetic Store', purchased_at: '2026-01-15', unit_price_eur: 20 }],
  history_limit: 200,
}

async function call(args: Record<string, unknown>) {
  const rpc = vi.fn().mockResolvedValue({ data: context, error: null })
  const response = await makeHandler({ rpc }, target).fetch(new Request(target.resource, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_import_context', arguments: args } }),
  }))
  const body = await response.text()
  const message = JSON.parse(body.split('\n').find(line => line.startsWith('data: '))?.slice(6) ?? body)
  const text: string = message.result.content[0].text
  return { rpc, result: message.result, text, payload: message.result.isError ? null : JSON.parse(text) }
}

describe('get_import_context sections', () => {
  it('returns the unchanged full context when sections is omitted', async () => {
    const { rpc, text } = await call({ query: 'gin' })
    expect(rpc).toHaveBeenCalledWith('boozer_mcp_call', { p_tool: 'get_import_context', p_args: { query: 'gin' } })
    expect(text).toBe(JSON.stringify({ environment: 'dev', result: context }))
  })

  it('returns only the Wishlist plus metadata and never forwards sections to the gateway', async () => {
    const { rpc, payload, text } = await call({ sections: ['wishlist'] })
    expect(rpc).toHaveBeenCalledWith('boozer_mcp_call', { p_tool: 'get_import_context', p_args: {} })
    expect(payload).toEqual({ environment: 'dev', result: { environment: 'dev', contract_version: 4, wishlist: context.wishlist } })
    expect(text.length).toBeLessThan(JSON.stringify({ environment: 'dev', result: context }).length / 3)
  })

  it('keeps query semantics and history_limit with the history section', async () => {
    const { rpc, payload } = await call({ query: 'gin', sections: ['history', 'items'] })
    expect(rpc).toHaveBeenCalledWith('boozer_mcp_call', { p_tool: 'get_import_context', p_args: { query: 'gin' } })
    expect(payload.result).toEqual({ environment: 'dev', contract_version: 4, history: context.history, items: context.items, history_limit: 200 })
  })

  it.each([[[]], [['wishlist', 'wishlist']], [['purchases']], ['wishlist']])('rejects invalid sections %j before calling the gateway', async (sections) => {
    const { rpc, result } = await call({ sections })
    expect(result.isError).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('passes gateway errors and non-object results through unprojected', async () => {
    expect(projectImportContext(null, ['wishlist'])).toBeNull()
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'MCP authorization denied', code: '42501' } })
    const response = await makeHandler({ rpc }, target).fetch(new Request(target.resource, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_import_context', arguments: { sections: ['wishlist'] } } }),
    }))
    const body = await response.text()
    expect(body).toContain('MCP authorization denied')
    expect(body).toContain('isError')
  })

  it('accepts every section once', () => {
    expect(Object.keys(projectImportContext(context, IMPORT_CONTEXT_SECTIONS) as object).sort()).toEqual(Object.keys(context).sort())
  })

  it('advertises the optional sections enum and keeps query in the tool schema', async () => {
    const response = await makeHandler({ rpc: vi.fn() }, target).fetch(new Request(target.resource, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    }))
    const body = await response.text()
    const message = JSON.parse(body.split('\n').find(line => line.startsWith('data: '))?.slice(6) ?? body)
    const tool = message.result.tools.find((t: { name: string }) => t.name === 'get_import_context')
    expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, idempotentHint: true })
    expect(Object.keys(tool.inputSchema.properties)).toEqual(['query', 'sections'])
    expect(tool.inputSchema.required ?? []).toEqual([])
    expect(tool.inputSchema.properties.sections.items.enum).toEqual([...IMPORT_CONTEXT_SECTIONS])
  })
})
