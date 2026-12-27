import { describe, expect, it, vi } from "vitest";
import {
  federationServerFromToml,
  parseFederationAddress,
  resolveFederationAddress,
} from "@/lib/federation";

const VALID_ACCOUNT = "GAKOHW5FUKSF3SXQQWLD647RQJPOR5RZOS4ITSMWC5NPC67DEXXYU43H";
const TOML = `
# example stellar.toml
FEDERATION_SERVER = "https://fed.example.com/federation"
`;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("parseFederationAddress", () => {
  it("splits name and domain and lowercases the domain", () => {
    expect(parseFederationAddress("alice*Example.COM")).toEqual({
      name: "alice",
      domain: "example.com",
    });
    expect(parseFederationAddress("  bob.smith+tag*stellar.org ")).toEqual({
      name: "bob.smith+tag",
      domain: "stellar.org",
    });
  });

  it("rejects plain addresses and malformed federation names", () => {
    expect(parseFederationAddress(VALID_ACCOUNT)).toBeNull();
    expect(parseFederationAddress("alice*")).toBeNull();
    expect(parseFederationAddress("*example.com")).toBeNull();
    expect(parseFederationAddress("a*b*example.com")).toBeNull();
    expect(parseFederationAddress("alice*localhost")).toBeNull();
    expect(parseFederationAddress("alice*127.0.0.1")).toBeNull();
    expect(parseFederationAddress("bad name*example.com")).toBeNull();
  });
});

describe("federationServerFromToml", () => {
  it("reads FEDERATION_SERVER from the [FEDERATION] section", () => {
    const toml = `[FEDERATION]\nFEDERATION_SERVER = "https://fed.example.com"\n`;
    expect(federationServerFromToml(toml)).toBe("https://fed.example.com");
  });

  it("ignores the key inside unrelated sections", () => {
    const toml = `[DOCUMENTATION]\nFEDERATION_SERVER = "https://wrong.example.com"\n`;
    expect(federationServerFromToml(toml)).toBeNull();
  });
});

describe("resolveFederationAddress", () => {
  it("resolves a name via stellar.toml and the federation server", async () => {
    const doFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(TOML, { status: 200 }))
      .mockResolvedValueOnce(jsonResponse({ account_id: VALID_ACCOUNT }));
    const result = await resolveFederationAddress("alice*example.com", { fetch: doFetch });

    expect(result).toEqual({
      ok: true,
      address: VALID_ACCOUNT,
      account: VALID_ACCOUNT,
      muxedId: null,
    });
    expect(doFetch).toHaveBeenCalledTimes(2);
    expect(doFetch.mock.calls[0]?.[0]).toBe("https://example.com/.well-known/stellar.toml");
    const [url, init] = doFetch.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("https://fed.example.com/federation");
    expect(init.method).toBe("POST");
    const params = new URLSearchParams(String(init.body));
    expect(params.get("type")).toBe("name");
    expect(params.get("q")).toBe("alice*example.com");
  });

  it("explains an unknown name (404 from the federation server)", async () => {
    const doFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(TOML, { status: 200 }))
      .mockResolvedValueOnce(new Response("not found", { status: 404 }));
    const result = await resolveFederationAddress("nobody*example.com", { fetch: doFetch });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/No Stellar account is registered/i);
  });

  it("explains a missing stellar.toml", async () => {
    const doFetch = vi.fn().mockResolvedValueOnce(new Response("nope", { status: 404 }));
    const result = await resolveFederationAddress("alice*example.com", { fetch: doFetch });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Could not read stellar.toml/i);
  });

  it("explains a domain without a federation server", async () => {
    const doFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("ORG_NAME = \"Example\"", { status: 200 }));
    const result = await resolveFederationAddress("alice*example.com", { fetch: doFetch });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/does not publish a federation server/i);
  });

  it("rejects a non-HTTPS federation server", async () => {
    const doFetch = vi.fn().mockResolvedValueOnce(
      new Response('FEDERATION_SERVER = "http://fed.example.com"', { status: 200 }),
    );
    const result = await resolveFederationAddress("alice*example.com", { fetch: doFetch });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/HTTPS/i);
    expect(doFetch).toHaveBeenCalledTimes(1);
  });

  it("explains a timeout", async () => {
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    const doFetch = vi.fn().mockRejectedValueOnce(timeout);
    const result = await resolveFederationAddress("alice*example.com", {
      fetch: doFetch,
      timeoutMs: 10,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Timed out reading stellar.toml/i);
  });

  it("explains a malformed federation response", async () => {
    const doFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(TOML, { status: 200 }))
      .mockResolvedValueOnce(jsonResponse({ memo: "hello" }));
    const result = await resolveFederationAddress("alice*example.com", { fetch: doFetch });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/did not return an account address/i);
  });

  it("explains an invalid account id in the response", async () => {
    const doFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(TOML, { status: 200 }))
      .mockResolvedValueOnce(jsonResponse({ account_id: "not-an-address" }));
    const result = await resolveFederationAddress("alice*example.com", { fetch: doFetch });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/invalid Stellar address/i);
  });

  it("explains malformed federation input without any request", async () => {
    const doFetch = vi.fn();
    const result = await resolveFederationAddress("alice*", { fetch: doFetch });
    expect(result.ok).toBe(false);
    expect(doFetch).not.toHaveBeenCalled();
  });
});
