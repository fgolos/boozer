import { neon, NeonDbError } from '@neondatabase/serverless'
import type { GatewayClient } from './handler'
import type { Identity, Target } from './security'

export function createGateway(target: Target, identity: Identity): GatewayClient {
  const connection = process.env.NEON_MCP_DATABASE_URL
  if (!connection) throw new Error('MCP database connection is not configured')
  const sql = neon(connection)
  return {
    async rpc(_name, args) {
      try {
        const rows = await sql`
          select boozer_mcp.call(
            ${target.environment}, ${identity.owner}::uuid, ${identity.client},
            ${identity.session}::uuid, ${target.resource}, ${args.p_tool}, ${JSON.stringify(args.p_args)}::jsonb
          ) as result
        `
        if (rows.length !== 1) throw new Error('Unexpected MCP gateway result')
        return { data: rows[0].result, error: null }
      } catch (error) {
        if (error instanceof NeonDbError && error.code) {
          return { data: null, error: { code: error.code, message: error.message } }
        }
        console.error('MCP database request failed', error)
        return { data: null, error: { message: 'MCP database request failed' } }
      }
    },
  }
}
