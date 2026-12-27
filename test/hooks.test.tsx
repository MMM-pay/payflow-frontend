// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { useAccountData } from "@/hooks/useAccountData";
import { useMerchantData } from "@/hooks/useMerchantData";
import type { ApiMandate } from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  isConfigured: vi.fn(),
  mandatesOf: vi.fn(),
  vaultHistory: vi.fn(),
  charges: vi.fn(),
  mandatesFor: vi.fn(),
  plans: vi.fn(),
  merchantSummary: vi.fn(),
  unpaidMandates: vi.fn(),
  planStats: vi.fn(),
  stream: vi.fn(),
}));

const payflowMock = vi.hoisted(() => ({
  vaultBalance: vi.fn(),
}));

const chainMock = vi.hoisted(() => ({
  chainMandatesOf: vi.fn(),
  chainMerchantMandatesPage: vi.fn(),
  chainMerchantSummary: vi.fn(),
  chainPlanSubscriberCount: vi.fn(),
  chainPlansOf: vi.fn(),
  chainUnpaidMandates: vi.fn(),
}));

const checkTrustline = vi.hoisted(() => vi.fn(async () => true));

vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/lazy-payflow", () => ({
  payflow: payflowMock,
  loadPayflow: async () => ({ checkTrustline }),
}));
vi.mock("@/lib/token", () => ({
  loadTokenMeta: async () => ({ symbol: "XLM", decimals: 7 }),
  metaFor: () => ({ symbol: "XLM", decimals: 7 }),
  useTokenMetas: () => new Map(),
}));
vi.mock("@/lib/chain", () => ({
  ...chainMock,
  sortVaultEventsNewestFirst: (events: unknown[]) => events,
  endable: () => true,
  MERCHANT_MANDATE_PAGE_SIZE: 50,
  mergeMandates: (existing: ApiMandate[], incoming: ApiMandate[]) => {
    const byId = new Map(existing.map((m) => [m.id, m]));
    for (const m of incoming) byId.set(m.id, m);
    return [...byId.values()];
  },
}));
vi.mock("@/lib/config", () => ({
  config: {
    contracts: { token: "C_TOKEN" },
    readSource: "G_READ",
  },
}));

const TOKENS = [] as const;

function mandate(id: number): ApiMandate {
  return {
    id,
    subscriber: "G_SUB",
    merchant: "G_MER",
    plan_id: 1,
    amount: "10000000",
    status: "Active",
    next_charge: 1700000000,
    created_at: 1690000000,
    charges_made: 0,
    period: 2592000,
    last_charge: 0,
    max_charges: 0,
    fee_bps: 0,
    token: "C_TOKEN",
  } as ApiMandate;
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.isConfigured.mockReturnValue(true);
  apiMock.stream.mockReturnValue(null);
  apiMock.mandatesOf.mockResolvedValue(null);
  apiMock.vaultHistory.mockResolvedValue(null);
  apiMock.charges.mockResolvedValue(null);
  apiMock.mandatesFor.mockResolvedValue(null);
  apiMock.plans.mockResolvedValue(null);
  apiMock.merchantSummary.mockResolvedValue(null);
  apiMock.unpaidMandates.mockResolvedValue(null);
  apiMock.planStats.mockResolvedValue(null);
  payflowMock.vaultBalance.mockResolvedValue(0n);
  chainMock.chainMandatesOf.mockRejectedValue(new Error("no chain"));
  chainMock.chainPlansOf.mockRejectedValue(new Error("no chain"));
  chainMock.chainMerchantMandatesPage.mockRejectedValue(new Error("no chain"));
  chainMock.chainMerchantSummary.mockReturnValue(null);
  chainMock.chainPlanSubscriberCount.mockResolvedValue(2);
  chainMock.chainUnpaidMandates.mockResolvedValue([]);
});

afterEach(cleanup);

describe("useAccountData", () => {
  it("loads balance, mandates and history from the indexer", async () => {
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate(1)] });
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    payflowMock.vaultBalance.mockResolvedValue(9_000_000n);
    apiMock.charges.mockResolvedValue({ charges: [] });

    const { result } = renderHook(() =>
      useAccountData({
        address: "G_SUB",
        viewAddress: "G_SUB",
        source: "G_SUB",
        configuredTokens: TOKENS,
      }),
    );

    await waitFor(() => expect(result.current.balance).toBe(9_000_000n));
    expect(result.current.mandates?.map((m) => m.id)).toEqual([1]);
    expect(result.current.mandatesFromApi).toBe(true);
    expect(result.current.indexerAvailable).toBe(true);
    expect(result.current.mandatesUnavailable).toBe(false);
    await waitFor(() =>
      expect(result.current.payments).toEqual({ status: "data", rows: [] }),
    );
  });

  it("falls back to contract state when the backend is not configured", async () => {
    apiMock.isConfigured.mockReturnValue(false);
    chainMock.chainMandatesOf.mockResolvedValue([mandate(2)]);
    payflowMock.vaultBalance.mockResolvedValue(5n);

    const { result } = renderHook(() =>
      useAccountData({
        address: "G_SUB",
        viewAddress: "G_SUB",
        source: "G_SUB",
        configuredTokens: TOKENS,
      }),
    );

    await waitFor(() => expect(result.current.mandates?.map((m) => m.id)).toEqual([2]));
    expect(result.current.mandatesFromApi).toBe(false);
    expect(result.current.indexerAvailable).toBe(false);
    // Charge history needs the indexer, so the page is told it is unavailable.
    expect(result.current.payments).toEqual({ status: "unavailable" });
    expect(apiMock.mandatesOf).toHaveBeenCalledWith("G_SUB");
    expect(chainMock.chainMandatesOf).toHaveBeenCalledWith("G_SUB", "G_SUB");
  });

  it("ignores a response that resolves after the wallet switched accounts", async () => {
    let resolveFirst: (value: { mandates: ApiMandate[] }) => void = () => {};
    apiMock.mandatesOf
      .mockImplementationOnce(
        () => new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockResolvedValueOnce({ mandates: [mandate(2)] });

    const { result, rerender } = renderHook(
      ({ viewAddress }) =>
        useAccountData({
          address: viewAddress,
          viewAddress,
          source: "G_READ",
          configuredTokens: TOKENS,
        }),
      { initialProps: { viewAddress: "G_A" } },
    );

    // Switch to B before A's read resolves.
    rerender({ viewAddress: "G_B" });
    await waitFor(() => expect(result.current.mandates?.map((m) => m.id)).toEqual([2]));

    await act(async () => {
      resolveFirst({ mandates: [mandate(1)] });
      await Promise.resolve();
    });
    expect(result.current.mandates?.map((m) => m.id)).toEqual([2]);
  });
});

describe("useMerchantData", () => {
  it("loads plans, mandates and summary from the indexer", async () => {
    apiMock.plans.mockResolvedValue({
      plans: [{ id: 1, name: "Pro", active: 1, token: "C_TOKEN" }],
    });
    apiMock.mandatesFor.mockResolvedValue({ mandates: [mandate(7)] });
    apiMock.merchantSummary.mockResolvedValue({
      totalCollected: "100",
      activeMandates: 1,
      chargeCount: 1,
    });
    apiMock.unpaidMandates.mockResolvedValue({ unpaid: [] });
    payflowMock.vaultBalance.mockResolvedValue(3n);

    const onLoaded = vi.fn();
    const { result } = renderHook(() =>
      useMerchantData({ address: "G_MER", onMandatesLoaded: onLoaded }),
    );

    await waitFor(() => expect(result.current.mandates?.map((m) => m.id)).toEqual([7]));
    expect(result.current.plans?.map((p) => p.id)).toEqual([1]);
    expect(result.current.summary?.totalCollected).toBe("100");
    expect(onLoaded).toHaveBeenCalledWith([mandate(7)]);
    await waitFor(() => expect(result.current.balances.G_SUB).toBe(3n));
  });

  it("falls back to contract state and pages through older mandates", async () => {
    apiMock.isConfigured.mockReturnValue(false);
    chainMock.chainPlansOf.mockResolvedValue([
      { id: 1, name: "Pro", active: 1, token: "C_TOKEN" },
    ]);
    chainMock.chainMerchantMandatesPage
      .mockResolvedValueOnce({ rows: [mandate(1)], total: 2 })
      .mockResolvedValueOnce({ rows: [mandate(2)], total: 2 });
    chainMock.chainUnpaidMandates.mockResolvedValue([]);
    payflowMock.vaultBalance.mockResolvedValue(1n);

    const { result } = renderHook(() =>
      useMerchantData({ address: "G_MER" }),
    );

    await waitFor(() => expect(result.current.mandates?.map((m) => m.id)).toEqual([1]));
    expect(result.current.mandatesComplete).toBe(false);
    expect(result.current.mandateTotal).toBe(2);

    await act(async () => {
      await result.current.loadMoreMandates();
    });

    await waitFor(() =>
      expect(result.current.mandates?.map((m) => m.id)).toEqual([1, 2]),
    );
    expect(result.current.mandatesComplete).toBe(true);
    expect(result.current.moreBusy).toBe(false);
    expect(chainMock.chainMerchantMandatesPage).toHaveBeenLastCalledWith(
      "G_MER",
      "G_MER",
      1,
      50,
    );
  });
});
