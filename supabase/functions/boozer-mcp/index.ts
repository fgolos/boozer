import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { createClient } from "@supabase/supabase-js";
import * as z from "zod/v4";
import { allowedOrigin, validMcpClaims, protectedResource, METADATA, UUID, HASH, DEV_URL } from "./security.ts";

const env = (key: string) => Deno.env.get(key);
const secureHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const challenge = () => new Response("Unauthorized", { status: 401, headers: {
  ...secureHeaders, "WWW-Authenticate": 'Bearer resource_metadata="' + METADATA + '", scope="openid"'
}});
const uuid = z.string().regex(UUID);
const revision = z.number().int().positive().max(2147483647);
const hash = z.string().regex(HASH);
const object = z.record(z.string(), z.unknown());
const empty = z.object({}).strict();
const security = [{ type: "oauth2", scopes: ["openid"] }];
const common = { openWorldHint: false };
type Args = Record<string, unknown>;

function makeHandler(client: ReturnType<typeof createClient>) {
  async function invoke(name: string, args: Args) {
    // All operations are routed through the fixed, owner- and client-bound RPC.
    // The existing private contract remains the sole source of business validation.
    const { data, error } = await client.rpc("boozer_mcp_call", { p_tool: name, p_args: args });
    if (error) return { isError: true as const, content: [{ type: "text" as const,
      text: JSON.stringify({ environment: "dev", error: error.message.slice(0, 1000), code: error.code }) }] };
    return { content: [{ type: "text" as const, text: JSON.stringify({ environment: "dev", result: data }) }] };
  }
  return createMcpHandler(() => {
    const server = new McpServer({ name: "boozer-dev", version: "0.1.1" }, {
      instructions: "DEV only. Use context or analytics to resolve IDs. All writes use persisted drafts. Present the exact current preview, revision and hash, then obtain explicit user approval before commit. No automatic duplicate overrides or retries; read draft status first. Never send receipts or private data to external tools."
    });
    function register<T extends z.ZodObject>(name: string, description: string, inputSchema: T,
      readOnlyHint: boolean, destructiveHint: boolean, idempotentHint: boolean) {
      server.registerTool(name, { description, inputSchema,
        annotations: { ...common, readOnlyHint, destructiveHint, idempotentHint },
        _meta: { securitySchemes: security } },
        async (args) => invoke(name, args as Args));
    }
    register("get_import_context", "Read current DEV catalog, wishlist, aliases and up to 200 recent matching purchases. For full history use query_purchases.",
      z.object({ query: z.string().max(500).nullable().optional() }).strict(), true, false, true);
    register("query_purchases", "Read full DEV purchase history with server-side totals. Filter periods using from and through (inclusive ISO dates), not year/month. Group by month for monthly totals, year for yearly totals, or omit grouping for detail rows. Totals cover all matching purchases. Continue with identical parameters, snapshot and next_offset.",
      z.object({
        filters: z.object({
          from: z.iso.date().optional().describe("Inclusive start date (YYYY-MM-DD)"),
          through: z.iso.date().optional().describe("Inclusive end date (YYYY-MM-DD)"),
          query: z.string().optional().describe("Literal case-insensitive substring in item/store/category/legacy name/notes"),
          item_ids: z.array(uuid).optional(),
          store_ids: z.array(uuid).optional(),
          purchase_ids: z.array(uuid).optional(),
          categories: z.array(z.string()).optional(),
          unit_volume_ml: z.number().int().positive().nullable().optional(),
          fx_currency: z.string().regex(/^[A-Z]{3}$/).nullable().optional()
        }).strict().optional().describe("Use from and through for a year or month; year/month are grouping dimensions, not filters."),
        group_by: z.array(z.enum(["year","month","day","item","category","store","volume","currency"])).max(4).optional(),
        order: z.enum(["default","group_asc","spend_desc","quantity_desc","count_desc","date_desc","date_asc"]).optional(),
        limit: z.number().int().min(1).max(100).optional(),
        offset: z.number().int().min(0).max(2147483647).optional(),
        snapshot: hash.nullable().optional()
      }).strict(), true, false, true);
    register("get_management_record", "Read one exact DEV item, store, purchase or wishlist record by verified ID.",
      z.object({ kind: z.enum(["item","store","purchase","wish"]), id: uuid }).strict(), true, false, true);
    register("list_import_drafts", "List open DEV import and management drafts.", empty, true, false, true);
    register("get_import_draft", "Read persisted DEV draft, revision, full approval hash, preview and commit receipt.",
      z.object({ id: uuid }).strict(), true, false, true);
    register("prepare_import", "Create or revise a DEV draft, not purchases. Contract v4: import payload has lines [{store_id OR store_name, item_id OR item_name + category, purchased_at (YYYY-MM-DD), quantity, unit_volume_ml (nullable), unit_price_eur}], optional receipt_key, receipt_total_eur, adjustment_eur, adjustment_note, wishlist_ids, duplicate_override and enrichment arrays. Management payload has changes [{op, id (existing records only), set (omit for remove_wish)}]; ops: update_item, update_store, update_purchase, add_wish, update_wish, remove_wish. add_wish set contains text and optional notes. Never mix changes and lines. Resolve existing IDs using read tools. Revision requires both id and expected_revision. Return complete server preview, revision and hash before asking approval.",
      z.object({ payload: object, id: uuid.optional(), expected_revision: revision.optional() }).strict(), false, false, false);
    register("discard_import", "Discard an open DEV draft only when the user explicitly requests it. No committed purchase deletion.",
      z.object({ id: uuid, expected_revision: revision }).strict(), false, true, false);
    register("commit_import", "Commit exactly one DEV draft after the human explicitly approves the exact current ID, revision, full hash and preview. Exact replay returns the same receipt. If outcome is uncertain, read draft before retrying.",
      z.object({ id: uuid, revision, approval_hash: hash }).strict(), false, true, true);
    return server;
  });
}

export async function handle(request: Request): Promise<Response> {
  if (env("SUPABASE_URL") !== DEV_URL) return new Response("Boozer MCP DEV is disabled", { status: 503, headers: secureHeaders });
  if (!allowedOrigin(request.headers.get("Origin"))) return new Response("Forbidden", { status: 403, headers: secureHeaders });
  const path = new URL(request.url).pathname;
  if (request.method === "GET" && path.endsWith("/.well-known/oauth-protected-resource")) {
    return Response.json(protectedResource(), { headers: secureHeaders });
  }
  if (!(path.endsWith("/boozer-mcp") || path.endsWith("/boozer-mcp/"))) {
    return new Response("Not found", { status: 404, headers: secureHeaders });
  }
  if (request.method !== "POST" && request.method !== "GET" && request.method !== "DELETE") {
    return new Response("Method not allowed", { status: 405, headers: secureHeaders });
  }
  const token = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9._-]+)$/i)?.[1];
  if (!token || token.length > 16384) return challenge();
  const key = env("SUPABASE_ANON_KEY");
  if (!key) return new Response("Boozer MCP DEV is disabled", { status: 503, headers: secureHeaders });
  const client = createClient(DEV_URL, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: "Bearer " + token } }
  });
  const { data, error } = await client.auth.getClaims(token);
  if (error || !data?.claims || !validMcpClaims(data.claims as unknown as Record<string, unknown>)) return challenge();
  // The database is the single source of truth for the verified owner/client binding.
  const access = await client.rpc("boozer_mcp_call", { p_tool: "check_access", p_args: {} });
  if (access.error || access.data?.authorized !== true) return challenge();
  // Bound memory use, including requests using chunked transfer encoding.
  if (request.method === "POST") {
    const declared = request.headers.get("Content-Length");
    if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > 400000)) {
      return new Response("Request too large", { status: 413, headers: secureHeaders });
    }
    if (!request.body) return new Response("Missing body", { status: 400, headers: secureHeaders });
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > 400000) {
          await reader.cancel();
          return new Response("Request too large", { status: 413, headers: secureHeaders });
        }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
    request = new Request(request.url, { method: "POST", headers: request.headers, body, signal: request.signal });
  }
  const response = await makeHandler(client).fetch(request);
  const headers = new Headers(response.headers);
  for (const [k,v] of Object.entries(secureHeaders)) headers.set(k,v);
  return new Response(response.body, { status: response.status, headers });
}
Deno.serve(handle);
