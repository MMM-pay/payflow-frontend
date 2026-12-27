import { describe, expect, it } from "vitest";
import { createTranslation } from "@/i18n/translate";
import * as format from "@/i18n/format";
import {
  mandateSummaryFields,
  mandateSummaryText,
  type MandateSummaryFormatter,
  type MandateSummaryInput,
} from "@/lib/mandate-summary";

const t = createTranslation("en");
const formatter: MandateSummaryFormatter = {
  t,
  amount: (raw) => format.formatAmount(raw, "en", { symbol: "XLM", decimals: 7 }, 4),
  period: (seconds) => format.formatPeriod(seconds, "en"),
  date: (seconds) => format.formatDate(seconds, "en"),
  feeRate: (bps) => format.formatFeeBps(bps, "en"),
  trialLength: (seconds) => `${seconds / 86_400}-day free trial`,
};

const PLAN = {
  id: 7,
  name: "Pro Monthly",
  merchant: "GMERCHANT",
  amount: "50000000",
  period: 2_592_000,
};

function input(overrides: Partial<MandateSummaryInput> = {}): MandateSummaryInput {
  return {
    plan: PLAN,
    limit: 3,
    feeBps: 100,
    now: 1_766_000_000,
    subscriber: "GSUBSCRIBER",
    hash: "a".repeat(64),
    ...overrides,
  };
}

describe("mandateSummaryText", () => {
  it("lists every mandate term in plain text", () => {
    const text = mandateSummaryText(input(), formatter);

    expect(text).toContain("Pro Monthly — subscription mandate");
    expect(text).toContain("Price: 5 XLM");
    expect(text).toContain("Billing period: per month");
    expect(text).toContain("Protocol fee: 0.05 XLM (1%)");
    expect(text).toContain("Charge limit: 3 charges, then the mandate completes.");
    expect(text).toContain("Total authorised: 15 XLM");
    expect(text).toContain("First charge: Due now");
    expect(text).toContain(
      "Cancellation: Cancel any time from your account page — no fee, and cancelling stops the next charge.",
    );
    expect(text).toContain("Transaction: " + "a".repeat(64));
  });

  it("says the fee is unavailable instead of pretending it is zero", () => {
    const fields = mandateSummaryFields(input({ feeBps: null }), formatter);
    expect(fields.find((field) => field.label === "Protocol fee")?.value).toBe(
      "Unavailable",
    );
  });

  it("describes an open-ended cap and a trial without inventing a final charge", () => {
    const text = mandateSummaryText(
      input({
        limit: 0,
        plan: { ...PLAN, trial: 14 * 86_400 },
      }),
      formatter,
    );

    expect(text).toContain(
      "Charge limit: No limit — charges continue until you cancel.",
    );
    expect(text).toContain("Free trial: 14-day free trial");
    expect(text).not.toContain("Final charge:");
    expect(text).not.toContain("Total authorised:");
  });
});
