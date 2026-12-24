import { describe, expect, it } from "vitest";
import {
  buildMerchantChargesCalendar,
  MERCHANT_CALENDAR_FILENAME,
} from "@/lib/merchant-calendar";
import type { ApiMandate } from "@/lib/api";

function makeMandate(overrides: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 1,
    subscriber: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN",
    merchant: "GCEZWKCA5VLDNRLN3RPRJMRZOX3Z6G5CHCGZWA5PNHZMD3FN89SKJM",
    plan_id: 1,
    amount: "10 XLM",
    period: 86_400 * 30,
    next_charge: 1_800_000_000,
    last_charge: 0,
    charges_made: 0,
    max_charges: 0,
    fee_bps: 0,
    status: "Active",
    ...overrides,
  };
}

describe("MERCHANT_CALENDAR_FILENAME", () => {
  it("has the expected value", () => {
    expect(MERCHANT_CALENDAR_FILENAME).toBe("payflow-expected-charges.ics");
  });
});

describe("buildMerchantChargesCalendar", () => {
  it("produces a valid VCALENDAR wrapper", () => {
    const ics = buildMerchantChargesCalendar([], { now: 1_800_000_000 });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain("VERSION:2.0");
  });

  it("includes a VEVENT for an active mandate", () => {
    const mandate = makeMandate({ next_charge: 1_800_100_000 });
    const ics = buildMerchantChargesCalendar([mandate], { now: 1_800_000_000 });
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("END:VEVENT");
    expect(ics).toContain("10 XLM");
  });

  it("skips non-Active mandates", () => {
    const paused = makeMandate({ status: "Paused", next_charge: 1_800_100_000 });
    const ics = buildMerchantChargesCalendar([paused], { now: 1_800_000_000 });
    expect(ics).not.toContain("BEGIN:VEVENT");
  });

  it("skips mandates with next_charge of 0", () => {
    const m = makeMandate({ next_charge: 0 });
    const ics = buildMerchantChargesCalendar([m], { now: 1_800_000_000 });
    expect(ics).not.toContain("BEGIN:VEVENT");
  });

  it("respects the horizon option", () => {
    const mandate = makeMandate({ next_charge: 1_800_100_000, period: 86_400 });
    const ics = buildMerchantChargesCalendar([mandate], {
      now: 1_800_000_000,
      horizon: 3,
    });
    const count = (ics.match(/BEGIN:VEVENT/g) ?? []).length;
    expect(count).toBe(3);
  });

  it("respects max_charges for capped mandates", () => {
    const mandate = makeMandate({
      next_charge: 1_800_100_000,
      period: 86_400,
      max_charges: 2,
      charges_made: 0,
    });
    const ics = buildMerchantChargesCalendar([mandate], {
      now: 1_800_000_000,
      horizon: 12,
    });
    const count = (ics.match(/BEGIN:VEVENT/g) ?? []).length;
    expect(count).toBe(2);
  });

  it("advances past-due next_charge to a future time", () => {
    const mandate = makeMandate({
      next_charge: 1_799_000_000,
      period: 86_400,
    });
    const ics = buildMerchantChargesCalendar([mandate], { now: 1_800_000_000, horizon: 1 });
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).not.toContain(":17990");
  });
});
