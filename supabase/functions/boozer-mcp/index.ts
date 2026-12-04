import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { createClient } from "@supabase/supabase-js";
import * as z from "zod/v4";
import { allowedOrigin, validMcpClaims, protectedResource, resolveTarget, type Target, UUID, HASH } from "./security.ts";

import { addPurchaseLinks } from "./purchase-links.ts";
import { renderPurchaseCard } from "./purchase-card-render.tsx";
import { getCardPplColor, MAX_PURCHASE_CARDS, resolveCardIds, purchaseCardsFromQuery, purchaseCardsTotal } from "./purchase-card-model.ts";
import { purchaseCardUri, PURCHASE_CARD_MIME, PURCHASE_CARD_META, purchaseCardHtml } from "./purchase-card-ui.ts";

const env = (key: string) => Deno.env.get(key);
const secureHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const challenge = (target: Target) => new Response("Unauthorized", { status: 401, headers: {
  ...secureHeaders, "WWW-Authenticate": 'Bearer resource_metadata="' + target.metadata + '", scope="openid"'
}});
const uuid = z.string().regex(UUID);
const revision = z.number().int().positive().max(2147483647);
const hash = z.string().regex(HASH);
const object = z.record(z.string(), z.unknown());
const empty = z.object({}).strict();
const security = [{ type: "oauth2", scopes: ["openid"] }];
const common = { openWorldHint: false };
type Args = Record<string, unknown>;

function createGatewayClient(url: string, key: string, token: string) {
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: "Bearer " + token } }
  });
}

function makeHandler(client: ReturnType<typeof createGatewayClient>, target: Target) {
  async function invoke(name: string, args: Args) {
    // All operations are routed through the fixed, owner- and client-bound RPC.
    // The existing private contract remains the sole source of business validation.
    const { data, error } = await client.rpc("boozer_mcp_call", { p_tool: name, p_args: args });
    if (error) return { isError: true as const, content: [{ type: "text" as const,
      text: JSON.stringify({ environment: target.environment, error: error.message.slice(0, 1000), code: error.code }) }] };
    return { content: [{ type: "text" as const, text: JSON.stringify({ environment: target.environment, result: addPurchaseLinks(name, args, data, target.environment) }) }] };
  }
  return createMcpHandler(() => {
    const server = new McpServer({ name: "boozer-" + target.environment, version: "0.2.5" }, {
      instructions: "Bound environment: " + target.environment + ". Never switch environments. Use context or analytics to resolve IDs. All writes use persisted drafts. Present the exact current preview, revision and hash, then obtain explicit user approval before commit. No automatic duplicate overrides or retries; read draft status first. Never send receipts or private data to external tools."
    });
    function register(name: string, description: string, inputSchema: z.ZodObject,
      readOnlyHint: boolean, destructiveHint: boolean, idempotentHint: boolean) {
      server.registerTool(name, { description, inputSchema,
        annotations: { ...common, readOnlyHint, destructiveHint, idempotentHint },
        _meta: { securitySchemes: security } },
        async (args: unknown) => invoke(name, args as Args));
    }
    register("get_import_context", "Read current Boozer catalog, wishlist, aliases and up to 200 recent matching purchases. For full history use query_purchases.",
      z.object({ query: z.string().max(500).nullable().optional() }).strict(), true, false, true);
    register("query_purchases", "Read full Boozer purchase history with server-side totals. Filter periods using from and through (inclusive ISO dates), not year/month. Group by month for monthly totals, year for yearly totals, or omit grouping for detail rows. Detail rows include a canonical purchase_url separate from product_url. Totals cover all matching purchases. Continue with identical parameters, snapshot and next_offset.",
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
    register("get_management_record", "Read one exact Boozer item, store, purchase or wishlist record by verified ID. Purchase results include canonical purchase_url.",
      z.object({ kind: z.enum(["item","store","purchase","wish"]), id: uuid }).strict(), true, false, true);
    register("list_import_drafts", "List open Boozer import and management drafts.", empty, true, false, true);
    register("get_import_draft", "Read persisted Boozer draft, revision, full approval hash, preview and commit receipt.",
      z.object({ id: uuid }).strict(), true, false, true);
    register("prepare_import", "Create or revise a Boozer draft, not purchases. Contract v4: import payload has lines [{store_id OR store_name, item_id OR item_name + category, purchased_at (YYYY-MM-DD), quantity, unit_volume_ml (nullable), unit_price_eur}], optional receipt_key, receipt_total_eur, adjustment_eur, adjustment_note, wishlist_ids, duplicate_override and enrichment arrays. Management payload has changes [{op, id (existing records only), set (omit for remove_wish)}]; ops: update_item, update_store, update_purchase, add_wish, update_wish, remove_wish. add_wish set contains text and optional notes. Never mix changes and lines. Resolve existing IDs using read tools. Revision requires both id and expected_revision. Return complete server preview, revision and hash before asking approval.",
      z.object({ payload: object, id: uuid.optional(), expected_revision: revision.optional() }).strict(), false, false, false);
    register("discard_import", "Discard an open Boozer draft only when the user explicitly requests it. No committed purchase deletion.",
      z.object({ id: uuid, expected_revision: revision }).strict(), false, true, false);
    register("commit_import", "Commit exactly one Boozer draft after the human explicitly approves the exact current ID, revision, full hash and preview. Exact replay returns the same receipt. If outcome is uncertain, read draft before retrying.",
      z.object({ id: uuid, revision, approval_hash: hash }).strict(), false, true, true);
    // Same authenticated read gateway in both isolated channels; no mutations.
    {
      const resourceUri = purchaseCardUri(target.environment);
      server.registerResource("Boozer purchase card", resourceUri,
        { mimeType: PURCHASE_CARD_MIME, description: "Read-only Boozer purchase view in " + target.environment },
        async () => ({ contents: [{ uri: resourceUri, mimeType: PURCHASE_CARD_MIME,
          text: purchaseCardHtml(target.environment), _meta: PURCHASE_CARD_META }] }));
      server.registerTool("show_purchase_card", {
        description: "Render one or up to 10 exact purchases in a single native Boozer App. Resolve IDs with query_purchases first. Pass id for one purchase or ids for a list, never both. Use one batch call for multiple purchases, preserving requested order. Read-only; no data changes.",
        inputSchema: z.object({ id: uuid.optional(), ids: z.array(uuid).min(1).max(MAX_PURCHASE_CARDS).optional() }).strict(),
        annotations: { ...common, readOnlyHint: true, destructiveHint: false, idempotentHint: true },
        _meta: { securitySchemes: security, ui: { resourceUri, visibility: ["model"] } }
      }, async (input) => {
        const fail = (message: string) => ({ isError: true as const, content: [{ type: "text" as const,
          text: JSON.stringify({ environment: target.environment, error: message }) }] });
        const ids = resolveCardIds(input);
        if (!ids) return fail("Provide one id or 1–10 distinct ids, not both");
        const { data, error } = await client.rpc("boozer_mcp_call", { p_tool: "query_purchases",
          p_args: { filters: { purchase_ids: ids }, limit: ids.length } });
        const cards = error ? null : purchaseCardsFromQuery(data, ids, target.environment);
        if (!cards) return fail("One or more purchases unavailable");
        const total = purchaseCardsTotal(cards);
        if (total === null) return fail("Invalid purchase total");
        // Bounded concurrent history reads; incomplete histories keep the neutral price color.
        await Promise.all(cards.map(async card => {
          card.ppl_color = await getCardPplColor(card, async (args) => {
            const history = await client.rpc("boozer_mcp_call", { p_tool: "query_purchases", p_args: args });
            return history.error ? null : history.data;
          });
        }));
        const html = cards.map(renderPurchaseCard);
        if (html.reduce((length, part) => length + part.length, 0) > 262144) return fail("Card content too large; request fewer purchases");
        // Retain the single-purchase result contract even for a one-element ids array.
        const result = cards.length === 1 ? cards[0] : { cards, count: cards.length, total_eur: total };
        const envelope = { environment: target.environment, result };
        return { structuredContent: { ...envelope, card_html: cards.length === 1 ? html[0] : html },
          content: [{ type: "text" as const, text: JSON.stringify(envelope) }] };
      });
    }
    return server;
  });
}

export async function handle(request: Request): Promise<Response> {
  const target = resolveTarget(env("SUPABASE_URL"), env("BOOZER_MCP_PROD_ENABLED") === "true");
  if (!target) return new Response("Boozer MCP is disabled", { status: 503, headers: secureHeaders });
  if (!allowedOrigin(request.headers.get("Origin"), target)) return new Response("Forbidden", { status: 403, headers: secureHeaders });
  const path = new URL(request.url).pathname;
  if (request.method === "GET" && path.endsWith("/.well-known/oauth-protected-resource")) {
    return Response.json(protectedResource(target), { headers: secureHeaders });
  }
  if (!(path.endsWith("/boozer-mcp") || path.endsWith("/boozer-mcp/"))) {
    return new Response("Not found", { status: 404, headers: secureHeaders });
  }
  if (request.method !== "POST" && request.method !== "GET" && request.method !== "DELETE") {
    return new Response("Method not allowed", { status: 405, headers: secureHeaders });
  }
  const token = request.headers.get("Authorization")?.match(/^Bearer ([A-Za-z0-9._-]+)$/i)?.[1];
  if (!token || token.length > 16384) return challenge(target);
  const key = env("SUPABASE_ANON_KEY");
  if (!key) return new Response("Boozer MCP is disabled", { status: 503, headers: secureHeaders });
  const client = createGatewayClient(target.url, key, token);
  const { data, error } = await client.auth.getClaims(token);
  if (error || !data?.claims || !validMcpClaims(data.claims as unknown as Record<string, unknown>, target)) return challenge(target);
  // The database is the single source of truth for the verified owner/client binding.
  const access = await client.rpc("boozer_mcp_call", { p_tool: "check_access", p_args: {} });
  if (access.error || access.data?.authorized !== true || access.data?.environment !== target.environment) return challenge(target);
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
  const response = await makeHandler(client, target).fetch(request);
  const headers = new Headers(response.headers);
  for (const [k,v] of Object.entries(secureHeaders)) headers.set(k,v);
  return new Response(response.body, { status: response.status, headers });
}
Deno.serve(handle);
