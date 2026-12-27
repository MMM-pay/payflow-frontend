import { describe, expect, it } from "vitest";
import type { MerchantChurnMonth } from "@/lib/churn";
import type { RevenuePoint } from "@/lib/revenue";
import {
  buildMonthlyStatement,
  currentStatementMonth,
  parseStatementMonth,
  statementMonthLabel,
  statementMonthRange,
} from "@/lib/statement";

const DEC_2026_START = Date.UTC(2026, 11, 1) / 1000;
const DAY = 86_400;

const revenue: RevenuePoint[] = [
  { start: Date.UTC(2026, 10, 30) / 1000, gross: 999n, fee: 99n, net: 900n },
  { start: DEC_2026_START + 2 * DAY, gross: 10_000_000n, fee: 100_000n, net: 9_900_000n },
  { start: DEC_2026_START, gross: 5_000_000n, fee: 50_000n, net: 4_950_000n },
];

const churn: MerchantChurnMonth[] = [
  { bucket: "2026-11", started: 1, cancelled: 1, ended: 0, completed: 0, net: 0 },
  { bucket: "2026-12", started: 12, cancelled: 3, ended: 2, completed: 1, net: 6 },
];

describe("statement month helpers", () => {
  it("parses only valid YYYY-MM keys", () => {
    expect(parseStatementMonth("2026-12")).toBe("2026-12");
    expect(parseStatementMonth("2026-13")).toBeNull();
    expect(parseStatementMonth("2026-1")).toBeNull();
    expect(parseStatementMonth(null)).toBeNull();
  });

  it("builds UTC month bounds", () => {
    expect(statementMonthRange("2026-12")).toEqual({
      from: Date.UTC(2026, 11, 1) / 1000,
      to: Date.UTC(2027, 0, 1) / 1000,
    });
    expect(statementMonthRange("bad")).toBeNull();
  });

  it("labels a month for people", () => {
    expect(statementMonthLabel("2026-12")).toBe("December 2026");
  });

  it("uses the current UTC month when no time is supplied", () => {
    expect(currentStatementMonth(Date.UTC(2026, 1, 15))).toBe("2026-02");
  });
});

describe("buildMonthlyStatement", () => {
  it("sums revenue for the chosen month only, as bigint", () => {
    const statement = buildMonthlyStatement({ month: "2026-12", revenue, churn });
    expect(statement.gross).toBe(15_000_000n);
    expect(statement.fees).toBe(150_000n);
    expect(statement.net).toBe(14_850_000n);
    expect(statement.hasRevenue).toBe(true);
    expect(statement.days.map((d) => d.start)).toEqual([DEC_2026_START, DEC_2026_START + 2 * DAY]);
  });

  it("reports new and lost subscribers from the matching churn bucket", () => {
    const statement = buildMonthlyStatement({ month: "2026-12", revenue, churn });
    expect(statement.hasChurn).toBe(true);
    expect(statement.newSubscribers).toBe(12);
    expect(statement.lostSubscribers).toBe(6);
    expect(statement.netSubscriberChange).toBe(6);
  });

  it("keeps a missing churn month distinct from zero", () => {
    const statement = buildMonthlyStatement({ month: "2027-01", revenue, churn });
    expect(statement.hasChurn).toBe(true);
    expect(statement.newSubscribers).toBeNull();
    expect(statement.lostSubscribers).toBeNull();
    expect(statement.netSubscriberChange).toBeNull();
    expect(statement.gross).toBe(0n);
  });

  it("marks reports unavailable when an endpoint returned null", () => {
    const statement = buildMonthlyStatement({ month: "2026-12", revenue: null, churn: null });
    expect(statement.hasRevenue).toBe(false);
    expect(statement.hasChurn).toBe(false);
    expect(statement.net).toBe(0n);
    expect(statement.newSubscribers).toBeNull();
  });
});
