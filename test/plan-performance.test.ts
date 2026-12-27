import { describe, expect, it } from "vitest";
import type { ApiMandate, ApiPlan } from "@/lib/api";
import {
  buildPlanPerformance,
  churnedInWindow,
  type PlanPerformanceRow,
} from "@/lib/plan-performance";

const NOW = 1_800_000_000;
const DAY = 86_400;
const MONTH = 2_592_000;

function plan(overrides: Partial<ApiPlan> = {}): ApiPlan {
  return {
    id: 1,
    merchant: "GMERCHANT",
    name: "Pro",
    token: "CTOKEN",
    amount: "10000000",
    period: MONTH,
    active: 1,
    ledger: 0,
    ...overrides,
  };
}

function mandate(overrides: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 1,
    subscriber: "GSUBSCRIBER",
    merchant: "GMERCHANT",
    plan_id: 1,
    amount: "10000000",
    period: MONTH,
    next_charge: NOW + DAY,
    last_charge: NOW,
    charges_made: 1,
    max_charges: 0,
    fee_bps: 100,
    status: "Active",
    token: "CTOKEN",
    ...overrides,
  };
}

describe("churnedInWindow", () => {
  it("counts terminal mandates whose last activity falls in the trailing window", () => {
    expect(churnedInWindow(mandate({ status: "Cancelled", last_charge: NOW - 10 * DAY }), NOW, 30)).toBe(true);
    expect(churnedInWindow(mandate({ status: "Completed", last_charge: NOW - 30 * DAY }), NOW, 30)).toBe(true);
    expect(churnedInWindow(mandate({ status: "Cancelled", last_charge: NOW - 31 * DAY }), NOW, 30)).toBe(false);
  });

  it("ignores active, paused and unplaceable terminal mandates", () => {
    expect(churnedInWindow(mandate({ status: "Active", last_charge: NOW }), NOW, 90)).toBe(false);
    expect(churnedInWindow(mandate({ status: "Paused", last_charge: NOW }), NOW, 90)).toBe(false);
    expect(churnedInWindow(mandate({ status: "Cancelled", last_charge: 0 }), NOW, 90)).toBe(false);
    expect(churnedInWindow(mandate({ status: "Cancelled", last_charge: NOW + DAY }), NOW, 90)).toBe(false);
    expect(churnedInWindow(mandate({ status: "Cancelled", last_charge: Number.NaN }), NOW, 90)).toBe(false);
  });
});

describe("buildPlanPerformance", () => {
  it("sums active subscribers and monthly-normalised committed MRR, and computes churn", () => {
    const plans = [
      plan({ id: 1, name: "Pro" }),
      plan({ id: 2, name: "" }),
    ];
    const mandates = [
      // 1 XLM monthly.
      mandate({ id: 1, plan_id: 1, amount: "10000000", period: MONTH }),
      // 2 XLM monthly: billed every half month.
      mandate({ id: 2, plan_id: 1, amount: "10000000", period: MONTH / 2 }),
      // Paused: not billing, but still not churned.
      mandate({ id: 3, plan_id: 1, status: "Paused", amount: "50000000" }),
      // Churned 10 days ago (inside 30/90 days, not inside 365? still inside 365).
      mandate({ id: 4, plan_id: 1, status: "Cancelled", last_charge: NOW - 10 * DAY }),
      // Churned 200 days ago: only inside the 365-day window.
      mandate({ id: 5, plan_id: 2, status: "Completed", last_charge: NOW - 200 * DAY }),
      // Terminal but no timestamp: cannot be placed in any window.
      mandate({ id: 6, plan_id: 2, status: "Cancelled", last_charge: 0 }),
    ];

    const rows = buildPlanPerformance(plans, mandates, NOW, 90);
    expect(rows).toHaveLength(2);
    const first = rows[0]!;
    expect(first).toMatchObject({
      planId: 1,
      name: "Pro",
      token: "CTOKEN",
      subscribers: 2,
      churned: 1,
      churnRate: 33.3,
    });
    expect(first.mrr).toBe(30_000_000n);
    const second = rows[1]!;
    expect(second).toMatchObject({
      planId: 2,
      name: "Plan #2",
      subscribers: 0,
      churned: 0,
      churnRate: null,
    });
    expect(second.mrr).toBe(0n);

    const wide = buildPlanPerformance(plans, mandates, NOW, 365);
    expect(wide[0]!.churned).toBe(1);
    expect(wide[1]!.churned).toBe(1);
    expect(wide[1]!.churnRate).toBe(100);
  });

  it("skips unreadable amounts and periods rather than throwing or inventing MRR", () => {
    const rows: PlanPerformanceRow[] = buildPlanPerformance(
      [plan()],
      [
        mandate({ id: 1, amount: "not-a-number" }),
        mandate({ id: 2, period: 0 }),
        mandate({ id: 3, amount: "10000000", period: MONTH }),
      ],
      NOW,
      90,
    );
    expect(rows[0]!.subscribers).toBe(3);
    expect(rows[0]!.mrr).toBe(10_000_000n);
  });

  it("returns one row per plan even when a plan has no mandates", () => {
    const rows = buildPlanPerformance([plan()], [], NOW, 90);
    expect(rows).toEqual([
      {
        planId: 1,
        name: "Pro",
        token: "CTOKEN",
        subscribers: 0,
        mrr: 0n,
        churned: 0,
        churnRate: null,
      },
    ]);
  });
});
