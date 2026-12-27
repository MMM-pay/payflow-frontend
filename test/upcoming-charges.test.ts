import { describe, expect, it } from "vitest";
import type { ApiMandate, ApiPlan } from "@/lib/api";
import {
  buildUpcomingCharges,
  groupUpcomingChargesByDay,
  MAX_UPCOMING_CHARGES_PER_MANDATE,
  summarizeUpcomingCharges,
} from "@/lib/upcoming-charges";

const MERCHANT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";
const SUBSCRIBER = "GAP6QFLXQD73URCC3EXU2WOQHIAREPCGMSIMKF5PFLLI5TR6HTMNDTIE";
const TOKEN_XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const TOKEN_USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const NOW = 1_792_000_000;
const DAY = 86_400;

function mandate(over: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 1,
    subscriber: SUBSCRIBER,
    merchant: MERCHANT,
    plan_id: 1,
    amount: "25000000", // 2.5 XLM
    period: 30 * DAY,
    next_charge: NOW + DAY,
    last_charge: 0,
    charges_made: 0,
    max_charges: 0,
    fee_bps: 100,
    status: "Active",
    token: TOKEN_XLM,
    ...over,
  };
}

function plan(over: Partial<ApiPlan> = {}): ApiPlan {
  return {
    id: 1,
    merchant: MERCHANT,
    name: "Pro Monthly",
    token: TOKEN_XLM,
    amount: "25000000",
    period: 30 * DAY,
    active: 1,
    ledger: 0,
    ...over,
  };
}

describe("buildUpcomingCharges", () => {
  it("lists the next charge of an active mandate with its plan name", () => {
    const charges = buildUpcomingCharges([mandate()], [plan()], {
      now: NOW,
      fallbackToken: TOKEN_XLM,
    });
    expect(charges).toHaveLength(1);
    expect(charges[0]).toMatchObject({
      key: `1:${NOW + DAY}`,
      mandateId: 1,
      planId: 1,
      planName: "Pro Monthly",
      subscriber: SUBSCRIBER,
      due: NOW + DAY,
      amount: 25_000_000n,
      token: TOKEN_XLM,
    });
  });

  it("falls back to Plan #id and the configured token when the row omits them", () => {
    const row = mandate({ plan_id: 9 });
    delete row.token;
    const charges = buildUpcomingCharges([row], [], {
      now: NOW,
      fallbackToken: TOKEN_USDC,
    });
    expect(charges[0]?.planName).toBe("Plan #9");
    expect(charges[0]?.token).toBe(TOKEN_USDC);
  });

  it("skips paused, cancelled, completed, capped and malformed mandates", () => {
    const charges = buildUpcomingCharges(
      [
        mandate({ id: 1, status: "Paused" }),
        mandate({ id: 2, status: "Cancelled" }),
        mandate({ id: 3, status: "Completed" }),
        mandate({ id: 4, max_charges: 3, charges_made: 3 }),
        mandate({ id: 5, next_charge: 0 }),
        mandate({ id: 6, period: 0 }),
        mandate({ id: 7, amount: "not-a-number" }),
        mandate({ id: 8, status: ["Active"] as unknown as string }),
      ],
      [],
      { now: NOW },
    );
    expect(charges.map((c) => c.mandateId)).toEqual([8]);
  });

  it("only includes charges inside the requested window", () => {
    const charges = buildUpcomingCharges(
      [
        mandate({ id: 1, next_charge: NOW - DAY }), // overdue, advances forward
        mandate({ id: 2, next_charge: NOW + 45 * DAY }), // beyond default window
      ],
      [],
      { now: NOW, windowDays: 30 },
    );
    expect(charges.map((c) => c.mandateId)).toEqual([1]);
    expect(charges[0]!.due).toBeGreaterThanOrEqual(NOW);
    expect(charges[0]!.due).toBeLessThanOrEqual(NOW + 30 * DAY);
  });

  it("expands recurring charges within the window up to the cap", () => {
    const charges = buildUpcomingCharges(
      [mandate({ period: 7 * DAY, max_charges: 3, charges_made: 0 })],
      [],
      { now: NOW, windowDays: 30 },
    );
    expect(charges.map((c) => c.due)).toEqual([
      NOW + DAY,
      NOW + 8 * DAY,
      NOW + 15 * DAY,
    ]);
  });

  it("applies a discount only for the discounted charges that remain", () => {
    const charges = buildUpcomingCharges(
      [
        mandate({
          period: 7 * DAY,
          max_charges: 3,
          discount_bps: 2000, // 20% off
          discount_charges: 2,
          discount_charges_made: 1,
        }),
      ],
      [],
      { now: NOW, windowDays: 30 },
    );
    expect(charges.map((c) => c.amount)).toEqual([
      20_000_000n, // 1 discounted charge left
      25_000_000n,
      25_000_000n,
    ]);
  });

  it("orders charges by due time and then mandate id", () => {
    const charges = buildUpcomingCharges(
      [
        mandate({ id: 2, next_charge: NOW + 2 * DAY }),
        mandate({ id: 1, next_charge: NOW + 2 * DAY }),
        mandate({ id: 3, next_charge: NOW + DAY }),
      ],
      [],
      { now: NOW },
    );
    expect(charges.map((c) => c.mandateId)).toEqual([3, 1, 2]);
  });

  it("bounds a very frequent mandate to the per-mandate cap", () => {
    const charges = buildUpcomingCharges(
      [mandate({ period: 60 })],
      [],
      { now: NOW, windowDays: 30 },
    );
    expect(charges).toHaveLength(MAX_UPCOMING_CHARGES_PER_MANDATE);
  });
});

describe("groupUpcomingChargesByDay", () => {
  it("groups charges by UTC day in date order", () => {
    const charges = buildUpcomingCharges(
      [
        mandate({ id: 1, next_charge: NOW + 2 * DAY }),
        mandate({ id: 2, next_charge: NOW + DAY }),
        mandate({ id: 3, next_charge: NOW + DAY + 3600 }),
      ],
      [],
      { now: NOW },
    );
    const groups = groupUpcomingChargesByDay(charges);
    expect(groups).toHaveLength(2);
    expect(groups[0]!.charges.map((c) => c.mandateId)).toEqual([2, 3]);
    expect(groups[1]!.charges.map((c) => c.mandateId)).toEqual([1]);
    expect(groups[0]!.day < groups[1]!.day).toBe(true);
  });
});

describe("summarizeUpcomingCharges", () => {
  it("totals separately per token", () => {
    const charges = buildUpcomingCharges(
      [
        mandate({ id: 1, token: TOKEN_XLM, amount: "10000000" }),
        mandate({ id: 2, token: TOKEN_XLM, amount: "5000000" }),
        mandate({ id: 3, token: TOKEN_USDC, amount: "3000000" }),
      ],
      [],
      { now: NOW },
    );
    const totals = summarizeUpcomingCharges(charges);
    expect(totals).toEqual(
      expect.arrayContaining([
        { token: TOKEN_XLM, total: 15_000_000n },
        { token: TOKEN_USDC, total: 3_000_000n },
      ]),
    );
    expect(totals).toHaveLength(2);
  });
});
