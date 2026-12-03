import { describe, expect, it } from "vitest";
import { authorized, getBinding, allowedOrigin, protectedResource, DEV_URL, ISSUER, RESOURCE } from "../../supabase/functions/boozer-mcp/security";

const ownerId = "11111111-1111-4111-8111-111111111111";
const clientId = "22222222-2222-4222-8222-222222222222";
const binding = { ownerId, clientId };
const verified = { iss: ISSUER, aud: RESOURCE, sub: ownerId, client_id: clientId, role: "authenticated",
  is_anonymous: false, boozer_mcp_access: "read_write", session_id: ownerId, exp: 101, nbf: 99 };
describe("Boozer MCP DEV fail-closed authorization", () => {
  const values = { BOOZER_MCP_ENABLED: "true", SUPABASE_URL: DEV_URL,
    BOOZER_MCP_CLIENT_ID: clientId, BOOZER_MCP_OWNER_ID: ownerId };
  it("only enables an exact DEV binding", () => {
    expect(getBinding(k => values[k as keyof typeof values])).toEqual(binding);
    for (const v of ["https://buvcwmdnvolbfvaypqti.supabase.co", "", DEV_URL + "/"]) {
      expect(getBinding(k => k === "SUPABASE_URL" ? v : values[k as keyof typeof values])).toBeNull();
    }
    expect(getBinding(k => k === "BOOZER_MCP_ENABLED" ? undefined : values[k as keyof typeof values])).toBeNull();
    expect(getBinding(k => k === "BOOZER_MCP_CLIENT_ID" ? "invalid" : values[k as keyof typeof values])).toBeNull();
  });
  it("accepts only the authenticated, bound OAuth client and resource", () => {
    expect(authorized(verified, binding, 100)).toBe(true);
    for (const [key, value] of Object.entries({ iss: "wrong", aud: "authenticated", sub: "wrong",
      client_id: "wrong", role: "service_role", is_anonymous: true, boozer_mcp_access: "read",
      session_id: "bad", exp: 100, nbf: 101 })) {
      expect(authorized({ ...verified, [key]: value }, binding, 100)).toBe(false);
    }
    expect(authorized({ ...verified, client_id: undefined }, binding, 100)).toBe(false);
    expect(authorized({ ...verified, exp: Infinity }, binding, 100)).toBe(false);
    expect(authorized({ ...verified, nbf: undefined }, binding, 100)).toBe(true);
  });
  it("rejects foreign browser origins and publishes the pinned resource", () => {
    expect(allowedOrigin(null)).toBe(true);
    expect(allowedOrigin("https://chatgpt.com")).toBe(true);
    expect(allowedOrigin("https://evil.example")).toBe(false);
    expect(allowedOrigin("null")).toBe(false);
    expect(protectedResource()).toMatchObject({ resource: RESOURCE, authorization_servers: [ISSUER] });
  });
});
