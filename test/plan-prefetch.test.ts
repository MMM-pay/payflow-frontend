import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiPlan } from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  plans: vi.fn(),
  mandatesFor: vi.fn(),
  charges: vi.fn(),
}));

const chainMock = vi.hoisted(() => ({
  chainPlans: vi.fn(),
  chainMandatesFor: vi.fn(),
  planChargeRow: vi.fn((charge: { mandate_id?: number; amount: string }, subscriber: string) => ({
    mandateId: charge.mandate_id ?? 1,
    subscriber,
    amount: charge.amount,
    fee: "0",
    net: charge.amount,
    txHash: "tx",
    ledger: 1,
  })),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/chain", () => chainMock);
vi.mock("@/lib/config", () => ({ config: { readSource: "SOURCE" } }));

import {
  allowsHoverPrefetch,
  clearPlanDetailCache,
  loadPlanDetail,
  prefetchPlanDetail,
  takePlanDetail,
} from "@/lib/plan-prefetch";

const PLAN: ApiPlan = {
  id: 42,
  merchant: "MERCHANT",
  name: "Pro Monthly",
  token: "TOKEN",
  amount: "10000000",
  period: 2592000,
  active: 1,
  ledger: 0,
};

const MANDATE = {
  id: 7,
  subscriber: "SUBSCRIBER",
  merchant: "MERCHANT",
  plan_id: 42,
  amount: "10000000",
  period: 2592000,
  next_charge: 0,
  last_charge: 0,
  charges_made: 1,
  max_charges: 0,
  fee_bps: 100,
  status: "Active",
};

beforeEach(() => {
  vi.clearAllMocks();
  clearPlanDetailCache();
  apiMock.plans.mockResolvedValue({ plans: [PLAN] });
  apiMock.mandatesFor.mockResolvedValue({ mandates: [MANDATE] });
  apiMock.charges.mockResolvedValue({
    charges: [{ mandate_id: 7, amount: "10000000", fee: "0", charges_made: 1, ledger: 5, tx_hash: "tx" }],
  });
  chainMock.chainPlans.mockResolvedValue([PLAN]);
  chainMock.chainMandatesFor.mockResolvedValue([MANDATE]);
});

describe("plan detail prefetch (#181)", () => {
  it("shares one in-flight load and serves later calls from the short-lived cache", async () => {
    const [first, second] = await Promise.all([loadPlanDetail(42), loadPlanDetail(42)]);
    expect(first).toBe(second);
    expect(apiMock.plans).toHaveBeenCalledTimes(1);
    expect(first.plan).toEqual(PLAN);
    expect(first.charges).toHaveLength(1);

    const third = await loadPlanDetail(42);
    expect(third).toEqual(first);
    expect(apiMock.plans).toHaveBeenCalledTimes(1);
  });

  it("prefetches from contract state when the indexer is not configured", async () => {
    apiMock.plans.mockResolvedValue(null);
    apiMock.mandatesFor.mockResolvedValue(null);
    apiMock.charges.mockResolvedValue(null);

    const detail = await loadPlanDetail(42);

    expect(detail.plan).toEqual(PLAN);
    expect(detail.direct).toBe(true);
    expect(detail.charges).toEqual([]);
    expect(chainMock.chainPlans).toHaveBeenCalledWith("SOURCE");
    expect(chainMock.chainMandatesFor).toHaveBeenCalledWith("SOURCE", "MERCHANT");
  });

  it("lets the plan page consume a prefetched entry once, then fetches fresh", async () => {
    prefetchPlanDetail(42);
    await vi.waitFor(() => expect(apiMock.charges).toHaveBeenCalled());

    const consumed = await takePlanDetail(42);
    expect(consumed.plan).toEqual(PLAN);
    expect(apiMock.plans).toHaveBeenCalledTimes(1);

    await takePlanDetail(42);
    expect(apiMock.plans).toHaveBeenCalledTimes(2);
  });

  it("ignores invalid plan ids and failed prefetches", async () => {
    prefetchPlanDetail(Number.NaN);
    expect(apiMock.plans).not.toHaveBeenCalled();

    apiMock.plans.mockRejectedValue(new Error("offline"));
    expect(() => prefetchPlanDetail(99)).not.toThrow();
    await Promise.resolve();
    expect(apiMock.plans).toHaveBeenCalledWith();
  });

  it("skips prefetch on touch-first screens that cannot hover", () => {
    const noHover = { matchMedia: () => ({ matches: false }) } as unknown as Window;
    const hover = { matchMedia: () => ({ matches: true }) } as unknown as Window;
    expect(allowsHoverPrefetch(noHover)).toBe(false);
    expect(allowsHoverPrefetch(hover)).toBe(true);
    expect(allowsHoverPrefetch(undefined)).toBe(true);
  });
});
