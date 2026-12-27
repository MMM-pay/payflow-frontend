import { describe, expect, it } from "vitest";
import type { ApiMandate } from "@/lib/api";
import { buildMandateOverview } from "@/lib/mandate-overview";

const TOKEN = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const OTHER_TOKEN = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

function mandate(overrides: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 1,
    subscriber: "GSUBSCRIBER",
    merchant: "GMERCHANT",
    plan_id: 42,
    amount: "10000000",
    period: 2_592_000,
    next_charge: 1_700_000_000,
    last_charge: 0,
    charges_made: 0,
    max_charges: 0,
    fee_bps: 100,
    status: "Active",
    token: TOKEN,
    ended_by: null,
    ...overrides,
  };
}

describe("buildMandateOverview (#290)", () => {
  it("lists only active and past-due mandates, soonest charge first", () => {
    const overview = buildMandateOverview(
      [
        mandate({ id: 1, next_charge: 300, status: "Active" }),
        mandate({ id: 2, next_charge: 100, status: "Paused" }),
        mandate({ id: 3, next_charge: 200, status: ["PastDue"] as unknown as string }),
        mandate({ id: 4, next_charge: 50, status: "Cancelled" }),
        mandate({ id: 5, next_charge: 100, status: ["Active"] as unknown as string }),
      ],
      100_000_000n,
      TOKEN,
    );
    expect(overview.rows.map((row) => row.mandate.id)).toEqual([5, 3, 1]);
    expect(overview.rows[1]!.status).toBe("PastDue");
    expect(overview.rows.every((row) => row.group === "active")).toBe(true);
  });

  it("sorts mandates without a next charge after dated ones", () => {
    const overview = buildMandateOverview(
      [
        mandate({ id: 1, next_charge: 0 }),
        mandate({ id: 2, next_charge: 500 }),
      ],
      50_000_000n,
      TOKEN,
    );
    expect(overview.rows.map((row) => row.mandate.id)).toEqual([2, 1]);
    expect(overview.rows[1]!.nextCharge).toBeNull();
  });

  it("allocates vault coverage in charge order and reports shortfalls", () => {
    const overview = buildMandateOverview(
      [
        mandate({ id: 1, amount: "10000000", next_charge: 200 }),
        mandate({ id: 2, amount: "10000000", next_charge: 100 }),
      ],
      15_000_000n,
      TOKEN,
    );
    // Soonest charge gets the first 10 XLM; the second is short by 5 XLM.
    expect(overview.rows[0]!.mandate.id).toBe(2);
    expect(overview.rows[0]!.coverage).toBe("covered");
    expect(overview.rows[0]!.shortfall).toBe(0n);
    expect(overview.rows[1]!.mandate.id).toBe(1);
    expect(overview.rows[1]!.coverage).toBe("short");
    expect(overview.rows[1]!.shortfall).toBe(5_000_000n);
    expect(overview.committed).toBe(20_000_000n);
    expect(overview.covered).toBe(15_000_000n);
    expect(overview.shortfall).toBe(5_000_000n);
  });

  it("leaves coverage unknown when the balance or token is unknown", () => {
    const rows = buildMandateOverview([mandate()], null, TOKEN);
    expect(rows.rows[0]!.coverage).toBe("unknown");
    expect(rows.shortfall).toBe(0n);

    const other = buildMandateOverview([mandate({ token: OTHER_TOKEN })], 100n, TOKEN);
    expect(other.rows[0]!.sameToken).toBe(false);
    expect(other.rows[0]!.coverage).toBe("unknown");
    expect(other.committed).toBe(0n);
  });

  it("uses the discounted next charge amount when a discount applies", () => {
    const overview = buildMandateOverview(
      [mandate({ amount: "10000000", discount_bps: 2000, discount_charges: 1, discount_charges_made: 0 })],
      10_000_000n,
      TOKEN,
    );
    expect(overview.rows[0]!.amount).toBe(8_000_000n);
    expect(overview.committed).toBe(8_000_000n);
  });

  it("ignores an unreadable amount and returns empty for a null list", () => {
    const overview = buildMandateOverview(
      [mandate({ amount: "not-a-number" })],
      10_000_000n,
      TOKEN,
    );
    expect(overview.rows[0]!.amount).toBe(0n);
    expect(overview.rows[0]!.coverage).toBe("unknown");

    expect(buildMandateOverview(null, 10n, TOKEN)).toEqual({
      rows: [],
      balance: 10n,
      committed: 0n,
      covered: 0n,
      shortfall: 0n,
    });
  });
});
