"use client";

import { useEffect, useState } from "react";
import { config } from "./config";
import { useReducedData } from "./useReducedData";

/**
 * Merchant display names, read from what the merchant itself publishes.
 *
 * Merchants appear across the app as raw `G…` addresses, which tells a
 * subscriber nothing about who they pay. Every Stellar account can publish a
 * `home_domain`, and that domain can serve a `stellar.toml` with an `ORG_NAME`
 * (SEP-1). That is the only name source available without a backend, so it
 * works in contract-only mode; it is *self-declared* — the protocol cannot
 * verify it — and the UI must say so rather than implying endorsement.
 *
 * Everything here fails quietly. A missing Horizon account, an empty home
 * domain, a 404, a toml without ORG_NAME, or a network error all resolve to
 * `null` so a display name can never break a page that is otherwise correct,
 * and misses are cached so a flapping network cannot hammer Horizon.
 */

/** How long one stellar.toml fetch may take before it is given up on. */
const TOML_TIMEOUT_MS = 5_000;

/** Longest merchant name shown from a stellar.toml (issue #191). */
export const TOML_NAME_MAX_LENGTH = 80;
/** Longest URL accepted from a stellar.toml; longer values are ignored. */
const TOML_URL_MAX_LENGTH = 2048;
/** Longest URL text shown beside an address before it is shortened. */
export const TOML_LINK_TEXT_MAX_LENGTH = 60;

export interface OrgMeta {
  /** Published ORG_NAME, or null. */
  name: string | null;
  /** Safe https URL from ORG_URL, or null for missing or unsafe values. */
  url: string | null;
  /** Capped ORG_URL text for plain-text display when the URL is not safe. */
  urlText: string | null;
}

const EMPTY_META: OrgMeta = { name: null, url: null, urlText: null };

/**
 * Address -> published metadata. A cached null name means the account has no
 * readable name and must not be re-fetched on every render.
 */
const cache = new Map<string, OrgMeta>();

/** Exported for tests. */
export function clearTomlCache(): void {
  cache.clear();
}

/** Shorten attacker-controlled toml text so one value cannot fill the page. */
export function clampTomlText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, Math.max(0, maxLength - 1))}…`;
}

/**
 * A URL from a stellar.toml is attacker-controlled. Only an absolute `https:`
 * URL with a host is safe to render as a link; `javascript:`, `data:`, plain
 * `http:` and malformed values return null so the caller shows plain text.
 */
export function safeTomlUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > TOML_URL_MAX_LENGTH) return null;
  if (/[\u0000-\u001f\u007f\s]/.test(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !parsed.hostname) return null;
  if (parsed.username || parsed.password) return null;
  return parsed.toString();
}

/** Read one top-level or [GENERAL] string value from a minimal stellar.toml. */
function fieldFromToml(toml: string, wantedKey: string): string | null {
  const key = wantedKey.toUpperCase();
  let section = "";
  for (const rawLine of toml.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const header = /^\[([^\]]+)\]$/.exec(line);
    if (header?.[1]) {
      section = header[1].trim().toUpperCase();
      continue;
    }
    if (section !== "" && section !== "GENERAL") continue;
    const kv = /^([A-Za-z0-9_-]+)\s*=\s*"((?:[^"\\]|\\.)*)"/.exec(line);
    if (kv?.[1] && kv[1].toUpperCase() === key) {
      const value = (kv[2] ?? "").trim();
      return value || null;
    }
  }
  return null;
}

/**
 * The `ORG_NAME` from a stellar.toml, or `null`. Minimal top-level TOML
 * reader: keys inside `[GENERAL]` (the default section) and at file level are
 * considered; everything else belongs to another document's identity. A real
 * TOML library would weigh more than this one field is worth.
 */
export function orgNameFromToml(toml: string): string | null {
  const name = fieldFromToml(toml, "ORG_NAME");
  return name ? clampTomlText(name, TOML_NAME_MAX_LENGTH) : null;
}

/**
 * The raw `ORG_URL` value from a stellar.toml, or `null`. Pass it to
 * `safeTomlUrl` before rendering an anchor; cap it before showing it as text.
 */
export function orgUrlFromToml(toml: string): string | null {
  return fieldFromToml(toml, "ORG_URL");
}

/**
 * The account's `home_domain` as published on Horizon. Throws on a missing
 * account or unreachable Horizon; callers decide what that means.
 */
async function fetchHomeDomain(address: string): Promise<string> {
  if (!config.horizonUrl) {
    throw new Error("Horizon URL is not configured.");
  }
  const res = await fetch(`${config.horizonUrl}/accounts/${address}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Horizon responded ${res.status}`);
  const data = (await res.json()) as { home_domain?: unknown };
  return typeof data.home_domain === "string" ? data.home_domain.trim() : "";
}

/** Default stellar.toml reader: one timed GET, `null` on any failure. */
async function fetchToml(url: string): Promise<string | null> {
  try {
    const origin = new URL(url).origin;
    const allowed = config.stellarTomlOrigins.includes(origin) ||
      (typeof window !== "undefined" && origin === window.location.origin);
    if (!allowed) return null;
  } catch {
    return null;
  }

  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(TOML_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

/** Injection points so tests never touch Horizon or the network. */
export interface OrgNameDeps {
  /** Resolves an account's home domain; defaults to Horizon. */
  homeDomain?: (address: string) => Promise<string>;
  /** Fetches a stellar.toml; defaults to a timed GET of /.well-known/. */
  toml?: (url: string) => Promise<string | null>;
}

/**
 * The merchant's self-declared name and website, read from its stellar.toml.
 * Makes no request at all when the account publishes no home domain, and
 * caches both hits and misses per address.
 */
export async function loadOrgMeta(
  address: string,
  deps: OrgNameDeps = {},
): Promise<OrgMeta> {
  if (!address) return EMPTY_META;
  const cached = cache.get(address);
  if (cached !== undefined) return cached;

  const readHomeDomain = deps.homeDomain ?? fetchHomeDomain;
  const readToml = deps.toml ?? fetchToml;

  let meta: OrgMeta = EMPTY_META;
  try {
    // A home domain is a bare host; tolerate a stray scheme or path.
    const domain = (await readHomeDomain(address))
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "")
      .toLowerCase();
    if (domain) {
      const toml = await readToml(`https://${domain}/.well-known/stellar.toml`);
      if (toml) {
        const rawUrl = orgUrlFromToml(toml);
        meta = {
          name: orgNameFromToml(toml),
          url: rawUrl ? safeTomlUrl(rawUrl) : null,
          urlText: rawUrl ? clampTomlText(rawUrl, TOML_LINK_TEXT_MAX_LENGTH) : null,
        };
      }
    }
  } catch {
    // Horizon down, account missing, domain dead: a name is a nicety, and
    // the address itself is always shown beside it.
    meta = EMPTY_META;
  }

  cache.set(address, meta);
  return meta;
}

/**
 * The merchant's self-declared `ORG_NAME`, or `null` when it cannot be
 * known. Wrapper around `loadOrgMeta` kept for callers that only need a name.
 */
export async function loadOrgName(
  address: string,
  deps: OrgNameDeps = {},
): Promise<string | null> {
  return (await loadOrgMeta(address, deps)).name;
}

/**
 * `loadOrgMeta` for components. Returns cached metadata immediately when the
 * address has been resolved before, then upgrades to the toml values.
 * Skips automatic network lookups when the user signals reduced-data.
 */
export function useOrgMeta(address: string | null | undefined): OrgMeta {
  const reducedData = useReducedData();
  const [meta, setMeta] = useState<OrgMeta>(
    () => (address && cache.get(address)) || EMPTY_META,
  );

  useEffect(() => {
    if (!address || reducedData) {
      if (!address) setMeta(EMPTY_META);
      return;
    }
    let live = true;
    void loadOrgMeta(address).then((resolved) => {
      if (live) setMeta(resolved);
    });
    return () => {
      live = false;
    };
  }, [address, reducedData]);

  return meta;
}

/**
 * `useOrgMeta` narrowed to the merchant name. Kept as the original hook for
 * callers that only show a name.
 */
export function useOrgName(address: string | null | undefined): string | null {
  return useOrgMeta(address).name;
}
