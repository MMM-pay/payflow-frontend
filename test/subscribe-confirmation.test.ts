import { describe, expect, it } from "vitest";
import { feeSplit } from "@/lib/format";
import {
  CHARGE_LIMIT_MESSAGE,
  checkChargeLimit,
  confirmationFor,
  subscribeReadiness,
} from "@/lib/subscribe-confirmation";

/**
 * The figures the subscribe confirmation shows (issue #139): amount, period,
 * protocol fee, charge cap and when the first charge lands.
 *
 * Pure tests: no React, no RPC. The point of most of these is that money stays
 * in the token's smallest unit as a `bigint` and that an unreadable fee is
 * reported as unknown rather than as a free transaction.
 */

const PLAN = { amount: "50000000", period: 2_592_000 };
const NOW = 1_766_000_000;

function summary(overrides: Partial<Parameters<typeof confirmationFor>[0]> = {}) {
  return confirmationFor({ plan: PLAN, limit: 0, feeBps: 100, now: NOW, ...overrides });
}

describe("confirmationFor: amounts", () => {
  it("splits the amount exactly as charge does, in bigint", () => {
    const result = summary();
    expect(result.gross).toBe(50_000_000n);
    expect(result.fee).toBe(500_000n);
    expect(result.net).toBe(49_500_000n);
    // Same integer division as the contract: not a percentage of a float.
    expect(result).toMatchObject(feeSplit(50_000_000n, 100));
  });

  it("keeps every figure a bigint, never a number", () => {
    const result = summary({ plan: { amount: "999999999999999999", period: 86_400 } });
    expect(typeof result.gross).toBe("bigint");
    expect(typeof result.fee).toBe("bigint");
    expect(typeof result.net).toBe("bigint");
  });

  it("accepts an amount that is already a bigint", () => {
    const result = summary({ plan: { amount: 12_345n, period: 60 } });
    expect(result.gross).toBe(12_345n);
  });

  it("clamps a rate past the contract's ceiling so the split and the percent agree", () => {
    const result = summary({ feeBps: 5_000 });
    expect(result.feeBps).toBe(1_000);
    expect(result.fee).toBe(5_000_000n);
  });

  it("reports an unreadable fee as unknown, not as zero", () => {
    const result = summary({ feeBps: null });
    expect(result.feeBps).toBeNull();
    expect(result.fee).toBeNull();
    expect(result.net).toBeNull();
    // The amount itself is still known: only the split is missing.
    expect(result.gross).toBe(50_000_000n);
  });

  it("does not throw on a malformed amount from a stale source", () => {
    const result = summary({ plan: { amount: "not-a-number", period: 60 } });
    expect(result.gross).toBe(0n);
  });
});

describe("confirmationFor: charge timing and cap", () => {
  it("says the first charge is due now when the plan has no trial", () => {
    const result = summary();
    expect(result.trialSeconds).toBe(0);
    expect(result.firstChargeAt).toBe(NOW);
    expect(result.firstChargeDueNow).toBe(true);
  });

  it("moves the first charge to the end of a trial", () => {
    const result = summary({ plan: { ...PLAN, trial: 14 * 86_400 } });
    expect(result.trialSeconds).toBe(1_209_600);
    expect(result.firstChargeAt).toBe(NOW + 1_209_600);
    expect(result.firstChargeDueNow).toBe(false);
  });

  it("treats a cap of 0 as open-ended and any other cap as bounded", () => {
    expect(summary({ limit: 0 }).openEnded).toBe(true);
    expect(summary({ limit: 1 }).openEnded).toBe(false);
    expect(summary({ limit: 12 })).toMatchObject({ openEnded: false, limit: 12 });
  });

  it("has no final charge or total commitment when open-ended", () => {
    const result = summary({ limit: 0 });
    expect(result.lastChargeAt).toBeNull();
    expect(result.totalCommitment).toBeNull();
  });

  it("says when a cap will end the mandate and what it authorises in total", () => {
    const result = summary({ limit: 3 });
    // Three charges: now, now + one period, now + two periods.
    expect(result.lastChargeAt).toBe(NOW + 2 * 2_592_000);
    expect(result.totalCommitment).toBe(150_000_000n);
  });

  it("keeps a one-charge cap on the first charge and a trial pushes it back", () => {
    const result = summary({ limit: 1, plan: { ...PLAN, trial: 86_400 } });
    expect(result.lastChargeAt).toBe(NOW + 86_400);
    expect(result.totalCommitment).toBe(50_000_000n);
  });

  it("does not report a final charge before the first when the period is malformed", () => {
    const result = summary({ limit: 3, plan: { amount: "100", period: 0 } });
    expect(result.lastChargeAt).toBe(NOW);
    expect(result.totalCommitment).toBe(300n);
  });

  it("derives the first and next charge dates and amounts", () => {
    const result = summary();
    expect(result.firstChargeAmount).toBe(50_000_000n);
    expect(result.nextChargeAt).toBe(NOW + 2_592_000);
    expect(result.nextChargeAmount).toBe(50_000_000n);
  });

  it("puts the next charge after a trial and hides it for a one-charge cap", () => {
    const trial = summary({ plan: { ...PLAN, trial: 86_400 } });
    expect(trial.nextChargeAt).toBe(NOW + 86_400 + 2_592_000);

    const single = summary({ limit: 1 });
    expect(single.nextChargeAt).toBeNull();
    expect(single.nextChargeAmount).toBeNull();

    const two = summary({ limit: 2 });
    expect(two.nextChargeAt).toBe(NOW + 2_592_000);
  });

  it("has no next charge when the period is malformed", () => {
    const result = summary({ plan: { amount: "100", period: 0 } });
    expect(result.nextChargeAt).toBeNull();
    expect(result.nextChargeAmount).toBeNull();
  });
});

describe("checkChargeLimit", () => {
  it.each([
    [undefined, 0],
    ["", 0],
    ["   ", 0],
    ["0", 0],
    ["1", 1],
    ["  12 ", 12],
  ])("reads %j as %i charges", (raw, expected) => {
    expect(checkChargeLimit(raw as string | undefined)).toEqual({ ok: true, limit: expected });
  });

  it.each(["2.5", "-1", "1e3", "twelve", "1 2", "1,000"])(
    "refuses %j rather than authorising a number nobody chose",
    (raw) => {
      expect(checkChargeLimit(raw)).toEqual({ ok: false, message: CHARGE_LIMIT_MESSAGE });
    },
  );

  it("refuses a count too large to survive as an integer", () => {
    expect(checkChargeLimit("9".repeat(30))).toEqual({
      ok: false,
      message: CHARGE_LIMIT_MESSAGE,
    });
  });
});

describe("subscribeReadiness", () => {
  it("is ready only when the wallet, network, plan and charge limit are valid", () => {
    expect(
      subscribeReadiness({
        address: "GSUBSCRIBER",
        networkMismatch: false,
        planReason: null,
        maxCharges: "0",
      }).ready,
    ).toBe(true);

    const blocked = subscribeReadiness({
      address: null,
      networkMismatch: true,
      planReason: "This plan is full. No seats are available.",
      maxCharges: "2.5",
    });
    expect(blocked.ready).toBe(false);
    expect(blocked.reasons).toEqual([
      "Connect a wallet first.",
      "Switch your wallet to the correct network first.",
      "This plan is full. No seats are available.",
      CHARGE_LIMIT_MESSAGE,
    ]);
  });
});
