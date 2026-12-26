import { describe, expect, it } from "vitest";
import type { ApiMandate, ApiPlan } from "@/lib/api";
import { revenueByToken } from "@/lib/revenue-breakdown";

const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

function plan(overrides: Partial<ApiPlan> = {}): ApiPlan {
  return {
    id: 1,
    merchant: "GMERCHANT",
    name: "Plan",
    token: XLM,
    amount: "10000000",
    period: 2_592_000,
    active: 1,
    ledger: 0,
    ...overrides,
  };
}

function mandate(overrides: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 1,
    subscriber: "GSUB",
    merchant: "GMERCHANT",
    plan_id: 1,
    amount: "10000000",
    period: 2_592_000,
    next_charge: 0,
    last_charge: 0,
    charges_made: 0,
    max_charges: 0,
    fee_bps: 100,
    status: "Active",
    token: XLM,
    ...overrides,
  };
}

describe("revenueByToken", () => {
  it("splits authoritative backend totals across settlement tokens with shares", () => {
    const rows = revenueByToken(
      [
        plan({ id: 1, token: XLM }),
        plan({ id: 2, token: USDC }),
        plan({ id: 3, token: USDC }),
      ],
      {
        1: { total_collected: "30000000" },
        2: { total_collected: "50000000" },
        3: { total_collected: "20000000" },
      },
      [],
    );
    expect(rows.map((r) => ({ token: r.token, net: r.net, share: r.share }))).toEqual([
      { token: USDC, net: 70_000_000n, share: 70 },
      { token: XLM, net: 30_000_000n, share: 30 },
    ]);
    expect(rows.every((r) => !r.estimated && r.gross === null && r.fee === null)).toBe(true);
  });

  it("falls back to mandate estimates when backend totals are absent", () => {
    const rows = revenueByToken(
      [plan({ id: 1, token: XLM }), plan({ id: 2, token: USDC })],
      {},
      [
        mandate({ id: 1, plan_id: 1, token: XLM, amount: "10000000", charges_made: 2, fee_bps: 100 }),
        mandate({ id: 2, plan_id: 2, token: USDC, amount: "20000000", charges_made: 1, fee_bps: 250 }),
      ],
    );
    const xlm = rows.find((r) => r.token === XLM)!;
    expect(xlm).toMatchObject({
      gross: 20_000_000n,
      fee: 200_000n,
      net: 19_800_000n,
      charges: 2,
      estimated: true,
    });
    const usdc = rows.find((r) => r.token === USDC)!;
    expect(usdc).toMatchObject({
      gross: 20_000_000n,
      fee: 500_000n,
      net: 19_500_000n,
      charges: 1,
      estimated: true,
    });
  });

  it("keeps a zero-revenue token that has a plan in the catalogue", () => {
    const rows = revenueByToken(
      [plan({ id: 1, token: XLM }), plan({ id: 2, token: USDC })],
      { 1: { total_collected: "1000000" }, 2: { total_collected: "0" } },
      [],
    );
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.token === USDC)?.share).toBe(0);
  });

  it("returns no rows when there are no plans or mandates", () => {
    expect(revenueByToken([], {}, [])).toEqual([]);
    expect(revenueByToken([], {}, null)).toEqual([]);
  });

  it("skips unreadable mandate figures and plans without a token", () => {
    const rows = revenueByToken(
      [plan({ id: 1, token: "" }), plan({ id: 2, token: XLM })],
      { 2: null },
      [
        mandate({ id: 1, plan_id: 2, token: "", amount: "bad", charges_made: -1 }),
        mandate({ id: 2, plan_id: 99, token: "", amount: "1000", charges_made: 1 }),
        mandate({ id: 3, plan_id: 99, token: USDC, amount: "1000", charges_made: 1, fee_bps: 20_000 }),
      ],
    );
    const xlm = rows.find((r) => r.token === XLM)!;
    expect(xlm.net).toBe(0n);
    expect(xlm.share).toBe(0);
    const usdc = rows.find((r) => r.token === USDC)!;
    expect(usdc.fee).toBe(1000n);
    expect(usdc.net).toBe(0n);
  });

  it("hides partial gross and fee figures when a token mixes both sources", () => {
    const rows = revenueByToken(
      [plan({ id: 1, token: XLM }), plan({ id: 2, token: XLM })],
      { 1: { total_collected: "10000000" }, 2: null },
      [mandate({ id: 1, plan_id: 2, token: XLM, amount: "5000000", charges_made: 1 })],
    );
    const xlm = rows.find((r) => r.token === XLM)!;
    expect(xlm.estimated).toBe(true);
    expect(xlm.gross).toBeNull();
    expect(xlm.fee).toBeNull();
    expect(xlm.net).toBe(14_950_000n);
  });
});
