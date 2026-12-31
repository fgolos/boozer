// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { makeHandler } from '@/lib/mcp/handler'
import { PURCHASE_APP_ORIGINS } from '@/lib/mcp/purchase-links'
import { DEV_ISSUER, resolveTarget } from '@/lib/mcp/security'

const target = resolveTarget({ BOOZER_MCP_ENV: 'dev', NEON_AUTH_BASE_URL: DEV_ISSUER, BOOZER_MCP_RESOURCE_URL: 'http://localhost:3434/api/mcp' })!
const purchaseId = '12345678-1234-1234-1234-123456789abc'
const inventory = {
  environment: 'dev', status: 'active', inventory_tracked: true, matched: 1, next_offset: null,
  items: [{ item_id: 'i1', name: 'Synthetic Gin', counts: { sealed: 1, open: 0, low: 0, finished: 0, removed: 0, active: 1 }, out_of_stock: false,
    bottles: [{ id: 'b1', status: 'sealed', volume_ml: 700, source: 'purchase', purchase_id: purchaseId }], bottles_truncated: false }],
}

async function call(args: unknown) {
  const rpc = vi.fn().mockResolvedValue({ data: inventory, error: null })
  const response = await makeHandler({ rpc }, target).fetch(new Request(target.resource, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_bar_inventory', arguments: args } }),
  }))
  const body = await response.text()
  const message = JSON.parse(body.split('\n').find(line => line.startsWith('data: '))?.slice(6) ?? body)
  return { rpc, isError: message.result.isError === true, text: message.result.content[0].text as string }
}

describe('get_bar_inventory', () => {
  it('reads through the environment-bound gateway and links bottles to their purchase', async () => {
    const args = { query: 'gin', status: 'out_of_stock', limit: 10, offset: 10 }
    const { rpc, isError, text } = await call(args)
    expect(isError).toBe(false)
    expect(rpc).toHaveBeenCalledWith('boozer_mcp_call', { p_tool: 'get_bar_inventory', p_args: args })
    const { environment, result } = JSON.parse(text)
    expect(environment).toBe('dev')
    expect(result.items[0].bottles[0].purchase_url).toBe(PURCHASE_APP_ORIGINS.dev + '/purchases/' + purchaseId + '/edit')
  })

  it.each([{ status: 'gone' }, { limit: 0 }, { item_ids: [] }, { item_ids: ['not-a-uuid'] }, { query: 'x'.repeat(201) }, { user_id: 'u1' }])(
    'rejects invalid arguments %j before calling the gateway', async (args) => {
      const { rpc, isError } = await call(args)
      expect(isError).toBe(true)
      expect(rpc).not.toHaveBeenCalled()
    })
})
