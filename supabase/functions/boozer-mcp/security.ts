// The first implementation is deliberately DEV-only. A production release requires a reviewed change.
export const DEV_URL = "https://frkiqzufgtcmruycajkp.supabase.co";
export const ISSUER = DEV_URL + "/auth/v1";
export const RESOURCE = DEV_URL + "/functions/v1/boozer-mcp";
export const METADATA = RESOURCE + "/.well-known/oauth-protected-resource";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const HASH = /^[a-f0-9]{64}$/;
export interface Binding { clientId: string; ownerId: string }
export function getBinding(env: (key: string) => string | undefined): Binding | null {
  const clientId = env("BOOZER_MCP_CLIENT_ID") ?? "";
  const ownerId = env("BOOZER_MCP_OWNER_ID") ?? "";
  if (env("BOOZER_MCP_ENABLED") !== "true" || env("SUPABASE_URL") !== DEV_URL ||
      !UUID.test(clientId) || !UUID.test(ownerId)) return null;
  return { clientId, ownerId };
}
// Only pass claims from Supabase auth.getClaims after signature verification.
export function authorized(claims: Record<string, unknown>, binding: Binding, now = Math.floor(Date.now()/1000)): boolean {
  return claims.iss === ISSUER &&
    claims.aud === RESOURCE &&
    claims.sub === binding.ownerId &&
    claims.client_id === binding.clientId &&
    claims.role === "authenticated" &&
    claims.is_anonymous === false &&
    claims.boozer_mcp_access === "read_write" &&
    typeof claims.session_id === "string" && UUID.test(claims.session_id) &&
    typeof claims.exp === "number" && Number.isFinite(claims.exp) && claims.exp > now &&
    (claims.nbf === undefined || (typeof claims.nbf === "number" && Number.isFinite(claims.nbf) && claims.nbf <= now));
}
export function allowedOrigin(origin: string | null): boolean {
  return origin === null || origin === "https://chatgpt.com" || origin === DEV_URL;
}
export function protectedResource() {
  return { resource: RESOURCE, authorization_servers: [ISSUER], scopes_supported: ["openid"], bearer_methods_supported: ["header"] };
}

// Signature, issuer, expiry, audience and claim shape are checked before the
// database checks the actual owner/client binding and live OAuth session.
export function validMcpClaims(claims: Record<string, unknown>): boolean {
  const { sub, client_id } = claims;
  if (typeof sub !== "string" || !UUID.test(sub) || typeof client_id !== "string" || !UUID.test(client_id)) return false;
  return authorized(claims, { ownerId: sub, clientId: client_id });
}
