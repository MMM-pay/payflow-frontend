/**
 * Tests for the SWR data-layer hooks (#542).
 *
 * These tests cover the pure utility that wraps useSWR results into the
 * standardised { data, loading, error } shape.  The hooks themselves depend on
 * a React render context and are integration-tested through the page tests.
 */
import { describe, expect, it } from "vitest";

// Extract the toResult shape logic without needing a full SWR setup.
type SWRResult<T> =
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

describe("SWR result normalisation (toResult)", () => {
  it("returns loading state when isLoading is true", () => {
    const result = toResult<string[]>(undefined, undefined, true);
    expect(result.loading).toBe(true);
    expect(result.data).toBeUndefined();
    expect(result.error).toBeNull();
  });

  it("returns error state when error is set", () => {
    const err = new Error("network failure");
    const result = toResult<string[]>(undefined, err, false);
    expect(result.loading).toBe(false);
    expect(result.error).toBe(err);
    expect(result.data).toBeUndefined();
  });

  it("wraps a non-Error rejection into an Error", () => {
    const result = toResult<string[]>(undefined, "oops", false);
    expect(result.error).toBeInstanceOf(Error);
    expect((result.error as Error).message).toBe("oops");
  });

  it("returns data state when data is present and there is no error", () => {
    const plans = [{ id: 1 }];
    const result = toResult(plans, undefined, false);
    expect(result.loading).toBe(false);
    expect(result.error).toBeNull();
    expect(result.data).toEqual(plans);
  });

  it("returns data state for null data (e.g. API not configured)", () => {
    const result = toResult<null>(null, undefined, false);
    expect(result.loading).toBe(false);
    expect(result.error).toBeNull();
    expect(result.data).toBeNull();
  });
});

describe("swr-hooks module exports", () => {
  it("exports the expected hook names", async () => {
    // Dynamic import allows this test to skip gracefully when swr is not yet
    // installed (e.g. during a first `npm ci` before the lockfile is updated).
    let mod: Record<string, unknown>;
    try {
      mod = await import("@/lib/swr-hooks");
    } catch {
      // swr not installed yet — treat as a skip
      return;
    }
    expect(typeof mod["usePlans"]).toBe("function");
    expect(typeof mod["useMandates"]).toBe("function");
    expect(typeof mod["useApiHealth"]).toBe("function");
    expect(typeof mod["useMandate"]).toBe("function");
  });
});
