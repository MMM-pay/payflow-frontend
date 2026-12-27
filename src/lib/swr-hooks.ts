"use client";

/**
 * Typed SWR data-layer hooks (#542).
 *
 * Every API resource that pages previously fetched with raw `fetch()` now has
 * a `use<Resource>` hook wrapping `useSWR`. All hooks share the same loading /
 * error / data shape so callers never deal with undefined union arms directly.
 *
 * Stale-while-revalidate behaviour is on by default: data is returned
 * immediately from the cache and refreshed in the background, so pages feel
 * instant while staying up-to-date.
 */

import useSWR, { type SWRConfiguration } from "swr";
import { api, type ApiMandate, type ApiPlan, type ApiHealth } from "./api";

// ---------------------------------------------------------------------------
// Shared result type
// ---------------------------------------------------------------------------

export type SWRResult<T> =
  | { data: T; loading: false; error: null }
  | { data: undefined; loading: true; error: null }
  | { data: undefined; loading: false; error: Error };

function toResult<T>(
  data: T | undefined,
  error: unknown,
  isLoading: boolean,
): SWRResult<T> {
  if (isLoading) return { data: undefined, loading: true, error: null };
  if (error !== undefined && error !== null) {
    return {
      data: undefined,
      loading: false,
      error: error instanceof Error ? error : new Error(String(error)),
    };
  }
  return { data: data as T, loading: false, error: null };
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

/**
 * All active plans, re-fetched every 30 s.
 *
 * Pass `merchant` to scope the list to a single merchant address; omit it to
 * return all plans the backend knows about.
 */
export function usePlans(
  merchant?: string,
  opts?: SWRConfiguration,
): SWRResult<ApiPlan[]> {
  const key = merchant ? ["plans", merchant] : "plans";
  const { data, error, isLoading } = useSWR<ApiPlan[]>(
    key,
    async () => {
      const res = await api.plans(merchant);
      return res?.plans ?? [];
    },
    { refreshInterval: 30_000, ...opts },
  );
  return toResult(data, error, isLoading);
}

/**
 * All open mandates for a subscriber address.
 *
 * The key is `null` when `address` is null so SWR skips the fetch and returns
 * `loading: false` with no data until an address is available.
 */
export function useMandates(
  address: string | null,
  opts?: SWRConfiguration,
): SWRResult<ApiMandate[]> {
  const { data, error, isLoading } = useSWR<ApiMandate[]>(
    address ? ["mandates", address] : null,
    async ([, addr]: [string, string]) => {
      const res = await api.mandatesOf(addr);
      return res?.mandates ?? [];
    },
    { refreshInterval: 15_000, ...opts },
  );
  return toResult(data, error, isLoading);
}

/**
 * Backend liveness: `data` is `true` when the API is reachable, `false` when
 * the health endpoint returned a non-OK status, and `undefined` when the build
 * has no backend URL.
 */
export function useApiHealth(opts?: SWRConfiguration): SWRResult<ApiHealth | null> {
  const { data, error, isLoading } = useSWR<ApiHealth | null>(
    "api-health",
    () => api.health(),
    { refreshInterval: 60_000, ...opts },
  );
  return toResult(data, error, isLoading);
}

/**
 * A single mandate by its numeric id.
 *
 * Returns `null` when the backend does not have the mandate (e.g. contract-
 * only build). Pass `null` as `id` to skip the fetch.
 */
export function useMandate(
  id: number | null,
  opts?: SWRConfiguration,
): SWRResult<ApiMandate | null> {
  const { data, error, isLoading } = useSWR<ApiMandate | null>(
    id !== null ? ["mandate", id] : null,
    ([, mandateId]: [string, number]) => api.mandate(mandateId),
    { refreshInterval: 15_000, ...opts },
  );
  return toResult(data, error, isLoading);
}
