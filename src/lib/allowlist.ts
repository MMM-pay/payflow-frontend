/**
 * Allowlist management for gated subscription plans.
 *
 * A gated plan restricts who may subscribe by maintaining an on-chain
 * allowlist. The merchant calls `enable_subscriber` to grant access and
 * `remove_subscriber` to revoke it. Both functions are thin wrappers around
 * the Payflow contract's allowlist entry points.
 */

/** Stellar account address: G + 55 base-32 characters. */
const ACCOUNT_RE = /^G[A-Z2-7]{55}$/;

/** Returns true when `address` is a structurally valid Stellar account address. */
export function isValidStellarAddress(address: string): boolean {
  return ACCOUNT_RE.test(address.trim());
}

export type AllowlistAction = "add" | "remove";

export interface AllowlistEntry {
  address: string;
}

export interface AllowlistValidation {
  valid: boolean;
  /** Set when valid is false. */
  error?: string;
}

/** Validates an address before it is submitted to the allowlist. */
export function validateAllowlistAddress(raw: string): AllowlistValidation {
  const address = raw.trim();
  if (!address) return { valid: false, error: "Address is required." };
  if (!isValidStellarAddress(address)) {
    return {
      valid: false,
      error: "Not a valid Stellar account address (must start with G and be 56 characters).",
    };
  }
  return { valid: true };
}

/**
 * Deduplicates and sorts an allowlist for stable display.
 *
 * The on-chain order is not meaningful to the UI, so entries are sorted
 * alphabetically by address so that the same list renders identically
 * across page loads.
 */
export function sortAllowlist(entries: AllowlistEntry[]): AllowlistEntry[] {
  const seen = new Set<string>();
  const unique: AllowlistEntry[] = [];
  for (const e of entries) {
    const key = e.address.trim();
    if (key && !seen.has(key)) {
      seen.add(key);
      unique.push({ address: key });
    }
  }
  return unique.sort((a, b) => a.address.localeCompare(b.address));
}

/**
 * Applies a local optimistic update to an allowlist while the on-chain
 * transaction is in flight. The caller reconciles with the on-chain state
 * once the transaction settles.
 */
export function applyAllowlistAction(
  entries: AllowlistEntry[],
  action: AllowlistAction,
  address: string,
): AllowlistEntry[] {
  const trimmed = address.trim();
  if (action === "add") {
    if (entries.some((e) => e.address === trimmed)) return entries;
    return sortAllowlist([...entries, { address: trimmed }]);
  }
  return entries.filter((e) => e.address !== trimmed);
}
