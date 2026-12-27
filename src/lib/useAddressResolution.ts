"use client";

import { useEffect, useMemo, useState } from "react";
import { parseStellarAddress } from "./format";
import { resolveFederationAddress, type FederationResult } from "./federation";

/**
 * Resolve one address field into the base `G…` account a contract call needs.
 *
 * Accepts all three forms a user may type:
 * - `G…` account: used as-is.
 * - `M…` muxed account: the base `G…` and the muxed id are shown, and the base
 *   account is returned for the contract.
 * - `name*domain`: resolved through SEP-2 federation. The lookup is debounced
 *   and cancellable so an account change or a new keystroke cannot apply a
 *   stale result.
 */
export interface AddressResolution {
  /** Text that was checked, trimmed. */
  query: string;
  /** Base `G…` account to pass to contracts, or null until valid/resolved. */
  account: string | null;
  /** Parsed muxed address when the input or federation result is `M…`. */
  muxed: { account: string; id: string; address: string } | null;
  /** Federation result when the input is `name*domain` and it resolved. */
  federation: { address: string; muxedId: string | null } | null;
  /** Readable failure for display, or null. */
  error: string | null;
  /** True while a federation lookup is in flight. */
  resolving: boolean;
}

type FederationState =
  | { query: string; result: FederationResult }
  | null;

export function useAddressResolution(raw: string, debounceMs = 350): AddressResolution {
  const query = raw.trim();
  const isFederation = query.includes("*");

  const parsed = useMemo(
    () => (query && !isFederation ? parseStellarAddress(query) : null),
    [query, isFederation],
  );

  const [fedState, setFedState] = useState<FederationState>(null);

  useEffect(() => {
    if (!isFederation) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void resolveFederationAddress(query).then((result) => {
        if (live) setFedState({ query, result });
      });
    }, debounceMs);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [isFederation, query, debounceMs]);

  if (!query) {
    return { query, account: null, muxed: null, federation: null, error: null, resolving: false };
  }

  if (isFederation) {
    const settled = fedState && fedState.query === query ? fedState.result : null;
    if (!settled) {
      return { query, account: null, muxed: null, federation: null, error: null, resolving: true };
    }
    if (!settled.ok) {
      return { query, account: null, muxed: null, federation: null, error: settled.error, resolving: false };
    }
    return {
      query,
      account: settled.account,
      muxed:
        settled.muxedId !== null
          ? { account: settled.account, id: settled.muxedId, address: settled.address }
          : null,
      federation: { address: settled.address, muxedId: settled.muxedId },
      error: null,
      resolving: false,
    };
  }

  if (!parsed) {
    return {
      query,
      account: null,
      muxed: null,
      federation: null,
      error: "That is not a valid Stellar account address.",
      resolving: false,
    };
  }
  if (parsed.kind === "muxed") {
    return {
      query,
      account: parsed.account,
      muxed: { account: parsed.account, id: parsed.id, address: parsed.input },
      federation: null,
      error: null,
      resolving: false,
    };
  }
  return { query, account: parsed.account, muxed: null, federation: null, error: null, resolving: false };
}
