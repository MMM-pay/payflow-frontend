// `/base` is the SDK without the RPC client or transaction builder: StrKey is
// a self-contained checksum helper, so importing it must not cost a bundle.
import { StrKey } from "@stellar/stellar-sdk/base";

/**
 * SEP-2 federation resolution for `name*domain` addresses.
 *
 * A federation address is resolved in two HTTPS steps:
 *
 * 1. Read `https://<domain>/.well-known/stellar.toml` (SEP-1) and take its
 *    `FEDERATION_SERVER`.
 * 2. POST `type=name&q=name*domain` to that server and read `account_id`.
 *
 * Both requests use a timeout, and both endpoints must be HTTPS: a federation
 * lookup that downgrades to plain HTTP would let a network attacker swap the
 * account the user is about to pay. Every failure returns a plain-language
 * reason rather than throwing, so a form can explain what went wrong.
 */

/** How long one network step may take before it is abandoned. */
export const FEDERATION_TIMEOUT_MS = 6_000;

export type FederationAddress = {
  /** Local part before the `*`. */
  name: string;
  /** Lower-cased host part after the `*`. */
  domain: string;
};

export type FederationResult =
  | {
      ok: true;
      /** The address the federation server returned, e.g. `G…` or `M…`. */
      address: string;
      /** Base `G…` account, because contracts only understand base accounts. */
      account: string;
      /** Muxed id when the server returned an `M…` address, else null. */
      muxedId: string | null;
    }
  | { ok: false; error: string };

/**
 * Split `name*domain` and check the parts. Returns null when the text is not
 * a federation address at all, so callers can keep validating plain addresses.
 */
export function parseFederationAddress(input: string): FederationAddress | null {
  const trimmed = input.trim();
  if (!trimmed.includes("*")) return null;
  const parts = trimmed.split("*");
  if (parts.length !== 2) return null;
  const [rawName = "", rawDomain = ""] = parts;
  const name = rawName.trim();
  const domain = rawDomain.trim().toLowerCase().replace(/\.$/, "");
  if (!name || !domain) return null;
  // The local part may contain most printable ASCII, but not whitespace, `*`
  // or characters that would change the query string.
  if (!/^[A-Za-z0-9._+-]+$/.test(name)) return null;
  if (domain.length > 253 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(domain)) {
    return null;
  }
  // Bare IP addresses are not federation domains.
  if (/^\d+(?:\.\d+){3}$/.test(domain)) return null;
  return { name, domain };
}

/**
 * Read a string key from a stellar.toml. Accepts the key at file level or in
 * `[FEDERATION]` / `[GENERAL]`; other sections belong to other SEPs.
 */
export function federationServerFromToml(toml: string): string | null {
  let section = "";
  for (const rawLine of toml.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const header = /^\[([^\]]+)\]$/.exec(line);
    if (header?.[1]) {
      section = header[1].trim().toUpperCase();
      continue;
    }
    if (section !== "" && section !== "FEDERATION" && section !== "GENERAL") continue;
    const kv = /^([A-Za-z0-9_-]+)\s*=\s*"((?:[^"\\]|\\.)*)"/.exec(line);
    if (kv?.[1] && kv[1].toUpperCase() === "FEDERATION_SERVER") {
      const value = (kv[2] ?? "").trim();
      return value || null;
    }
  }
  return null;
}

/** Only an https URL with no credentials may serve federation responses. */
function safeFederationUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function isTimeout(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = (error as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

export interface FederationDeps {
  /** Injectable fetch for tests; defaults to the global fetch. */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** Override the per-request timeout in milliseconds. */
  timeoutMs?: number;
}

async function request(
  doFetch: (input: string, init?: RequestInit) => Promise<Response>,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  return doFetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/**
 * Resolve a `name*domain` federation address to a Stellar account.
 *
 * Returns `{ ok: false, error }` with a readable reason for every failure:
 * malformed address, unreachable or unreadable stellar.toml, missing or
 * non-HTTPS federation server, timeout, unknown name, or a bad account id.
 */
export async function resolveFederationAddress(
  input: string,
  deps: FederationDeps = {},
): Promise<FederationResult> {
  const parsed = parseFederationAddress(input);
  if (!parsed) {
    return {
      ok: false,
      error: "Enter an address as name*domain.com, for example alice*example.com.",
    };
  }
  const { name, domain } = parsed;
  const doFetch = deps.fetch ?? fetch;
  const timeoutMs = deps.timeoutMs ?? FEDERATION_TIMEOUT_MS;
  const tomlUrl = `https://${domain}/.well-known/stellar.toml`;

  let toml: string;
  try {
    const res = await request(doFetch, tomlUrl, { cache: "no-store" }, timeoutMs);
    if (!res.ok) {
      return {
        ok: false,
        error: `Could not read stellar.toml for ${domain} (server answered ${res.status}).`,
      };
    }
    toml = await res.text();
  } catch (error) {
    return {
      ok: false,
      error: isTimeout(error)
        ? `Timed out reading stellar.toml for ${domain}.`
        : `Could not reach ${domain} to read its stellar.toml.`,
    };
  }

  const server = federationServerFromToml(toml);
  if (!server) {
    return {
      ok: false,
      error: `${domain} does not publish a federation server in its stellar.toml.`,
    };
  }
  const federationUrl = safeFederationUrl(server);
  if (!federationUrl) {
    return {
      ok: false,
      error: `The federation server for ${domain} does not use a valid HTTPS URL.`,
    };
  }

  const query = `${name}*${domain}`;
  let body: unknown;
  try {
    const res = await request(
      doFetch,
      federationUrl,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ type: "name", q: query }).toString(),
        cache: "no-store",
      },
      timeoutMs,
    );
    if (res.status === 404) {
      return { ok: false, error: `No Stellar account is registered for ${query}.` };
    }
    if (!res.ok) {
      return {
        ok: false,
        error: `The federation server for ${domain} answered with status ${res.status}.`,
      };
    }
    body = (await res.json()) as unknown;
  } catch (error) {
    return {
      ok: false,
      error: isTimeout(error)
        ? `The federation server for ${domain} timed out.`
        : `Could not reach the federation server for ${domain}.`,
    };
  }

  const accountId =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as { account_id?: unknown }).account_id
      : undefined;
  if (typeof accountId !== "string" || !accountId.trim()) {
    return {
      ok: false,
      error: `The federation server for ${domain} did not return an account address.`,
    };
  }
  const address = accountId.trim();

  if (StrKey.isValidEd25519PublicKey(address)) {
    return { ok: true, address, account: address, muxedId: null };
  }
  if (StrKey.isValidMed25519PublicKey(address)) {
    const raw = StrKey.decodeMed25519PublicKey(address);
    const account = StrKey.encodeEd25519PublicKey(raw.subarray(0, 32));
    let id = 0n;
    for (const byte of raw.subarray(32, 40)) id = (id << 8n) | BigInt(byte);
    return { ok: true, address, account, muxedId: id.toString() };
  }
  return {
    ok: false,
    error: `The federation server for ${domain} returned an invalid Stellar address.`,
  };
}
