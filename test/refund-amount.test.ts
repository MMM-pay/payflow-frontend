import { describe, expect, it } from "vitest";
import {
  mandateFromContract,
  mandateRefundableAmount,
  mandateSupportsRefund,
  type ContractMandate,
} from "@/lib/payflow-core";
import { mandateToApi } from "@/lib/chain";

/** A mandate as `get_mandate` returns it after one 1 XLM charge. */
function mandate(over: Partial<ContractMandate> = {}): ContractMandate {
  return {
    id: 7n,
    subscriber: "GSUBSCRIBER",
    merchant: "GMERCHANT",
    plan_id: 1n,
    token: "CTOKEN",
    amount: 10_000_000n,
    period: 60n,
    next_charge: 60n,
    last_charge: 0n,
    charges_made: 1,
    max_charges: 0,
    fee_bps: 100,
    status: ["Active"],
    paused_until: 0n,
    keeper_bps: 0,
    referral_bps: 0,
    referrer: null,
    refunded: 0n,
    total_spent: 10_000_000n,
    ...over,
  };
}

const refundable = (over: Partial<ContractMandate> = {}) =>
  mandateFromContract(mandate(over)).refundable_amount;

describe("what a merchant can still refund", () => {
  it("is what was billed, less the fee, the keeper tip and earlier refunds", () => {
    expect(refundable()).toBe(9_900_000n);
    expect(refundable({ keeper_bps: 100 })).toBe(9_801_000n);
    expect(refundable({ refunded: 4_000_000n })).toBe(5_900_000n);
    expect(refundable({ total_spent: 0n })).toBe(0n);
  });

  it("takes a referral share only when there is a referrer", () => {
    expect(refundable({ referral_bps: 1_000 })).toBe(9_900_000n);
    expect(refundable({ referral_bps: 1_000, referrer: "GREFERRER" })).toBe(8_910_000n);
  });

  it("follows what was billed, not the plan price", () => {
    expect(refundable({ total_spent: 5_000_000n })).toBe(4_950_000n);
  });

  it("never goes below zero", () => {
    expect(refundable({ refunded: 20_000_000n })).toBe(0n);
  });

  it("survives the decimal-string form the mandate lists use", () => {
    const row = mandateToApi(mandateFromContract(mandate()));
    expect(row.refundable_amount).toBe("9900000");
    expect(mandateSupportsRefund(row)).toBe(true);
    expect(mandateRefundableAmount(row)).toBe(9_900_000n);
  });

  it("does not guess at an amount it cannot read", () => {
    expect(mandateRefundableAmount({ refundable_amount: "1.5" })).toBeNull();
    expect(mandateRefundableAmount({})).toBeNull();
  });
});
