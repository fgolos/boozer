export const DEV_URL = "https://frkiqzufgtcmruycajkp.supabase.co";
export const PROD_URL = "https://buvcwmdnvolbfvaypqti.supabase.co";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const HASH = /^[a-f0-9]{64}$/;
export type Environment = "dev" | "prod";
export interface Target { environment: Environment; url: string; issuer: string; resource: string; metadata: string }
export interface Binding { clientId: string; ownerId: string }
export function resolveTarget(url: string | undefined, prodEnabled: boolean): Target | null {
  const environment = url === DEV_URL ? "dev" : url === PROD_URL && prodEnabled ? "prod" : null;
  if (!environment || !url) return null;
  const resource = url + "/functions/v1/boozer-mcp";
  return { environment, url, issuer: url + "/auth/v1", resource, metadata: resource + "/.well-known/oauth-protected-resource" };
}
// Only pass claims from Supabase auth.getClaims after signature verification.
export function authorized(claims: Record<string, unknown>, binding: Binding, target: Target, now = Math.floor(Date.now()/1000)): boolean {
  return claims.iss === target.issuer &&
    claims.aud === target.resource &&
    claims.sub === binding.ownerId &&
    claims.client_id === binding.clientId &&
    claims.role === "authenticated" &&
    claims.is_anonymous === false &&
    claims.boozer_mcp_access === "read_write" &&
    typeof claims.session_id === "string" && UUID.test(claims.session_id) &&
    typeof claims.exp === "number" && Number.isFinite(claims.exp) && claims.exp > now &&
    (claims.nbf === undefined || (typeof claims.nbf === "number" && Number.isFinite(claims.nbf) && claims.nbf <= now));
}
export function allowedOrigin(origin: string | null, target: Target): boolean {
  return origin === null || origin === "https://chatgpt.com" || origin === target.url;
}
export function protectedResource(target: Target) {
  return { resource: target.resource, authorization_servers: [target.issuer], scopes_supported: ["openid"], bearer_methods_supported: ["header"] };
}
// DB independently enforces the registered owner, client and live session.
export function validMcpClaims(claims: Record<string, unknown>, target: Target): boolean {
  const { sub, client_id } = claims;
  if (typeof sub !== "string" || !UUID.test(sub) || typeof client_id !== "string" || !UUID.test(client_id)) return false;
  return authorized(claims, { ownerId: sub, clientId: client_id }, target);
}
