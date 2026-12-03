import { describe, expect, it } from "vitest";
import { authorized, resolveTarget, allowedOrigin, protectedResource, validMcpClaims, DEV_URL, PROD_URL } from "../../supabase/functions/boozer-mcp/security";
const ownerId = "11111111-1111-4111-8111-111111111111";
const clientId = "22222222-2222-4222-8222-222222222222";
const binding = { ownerId, clientId };
const dev = resolveTarget(DEV_URL, false)!;
const prod = resolveTarget(PROD_URL, true)!;
const verified = { iss: dev.issuer, aud: dev.resource, sub: ownerId, client_id: clientId, role: "authenticated",
  is_anonymous: false, boozer_mcp_access: "read_write", session_id: ownerId, exp: 101, nbf: 99 };
describe("Boozer MCP fail-closed environment authorization", () => {
  it("only allows exact known projects; PROD explicitly enabled", () => {
    expect(dev.environment).toBe("dev");
    expect(prod.environment).toBe("prod");
    expect(resolveTarget(PROD_URL, false)).toBeNull();
    for (const url of [undefined, "", DEV_URL + "/", "https://other.supabase.co"]) expect(resolveTarget(url, true)).toBeNull();
  });
  it("accepts only bound OAuth claims and rejects cross-environment replay", () => {
    expect(authorized(verified, binding, dev, 100)).toBe(true);
    expect(authorized(verified, binding, prod, 100)).toBe(false);
    const prodClaims = { ...verified, iss: prod.issuer, aud: prod.resource };
    expect(authorized(prodClaims, binding, prod, 100)).toBe(true);
    expect(authorized(prodClaims, binding, dev, 100)).toBe(false);
    for (const [key, value] of Object.entries({ iss: "wrong", aud: "authenticated", sub: "wrong",
      client_id: "wrong", role: "service_role", is_anonymous: true, boozer_mcp_access: "read",
      session_id: "bad", exp: 100, nbf: 101 })) {
      expect(authorized({ ...verified, [key]: value }, binding, dev, 100)).toBe(false);
    }
    expect(authorized({ ...verified, client_id: undefined }, binding, dev, 100)).toBe(false);
    expect(authorized({ ...verified, exp: Infinity }, binding, dev, 100)).toBe(false);
    expect(authorized({ ...verified, nbf: undefined }, binding, dev, 100)).toBe(true);
    expect(validMcpClaims({ ...verified, sub: "bad" }, dev)).toBe(false);
  });
  it("rejects foreign origins and publishes target-specific metadata", () => {
    for (const target of [dev, prod]) {
      expect(allowedOrigin(null,target)).toBe(true);
      expect(allowedOrigin("https://chatgpt.com",target)).toBe(true);
      expect(allowedOrigin(target.url,target)).toBe(true);
      expect(allowedOrigin("https://evil.example",target)).toBe(false);
      expect(allowedOrigin("null",target)).toBe(false);
      expect(protectedResource(target)).toMatchObject({ resource: target.resource, authorization_servers: [target.issuer] });
    }
    expect(allowedOrigin(DEV_URL, prod)).toBe(false);
  });
});
