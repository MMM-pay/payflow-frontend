import { describe, expect, it } from "vitest";
import {
  applySubscriptionViewParams,
  filterMandatesByStatus,
  groupMandatesByMerchant,
  parseSubscriptionSort,
  parseSubscriptionStatusFilter,
  sortMandates,
} from "@/lib/subscription-view";

describe("subscription view URL parameters (#199)", () => {
  it("parses valid values and falls back to defaults for unknown ones", () => {
    expect(parseSubscriptionStatusFilter("active")).toBe("active");
    expect(parseSubscriptionStatusFilter("paused")).toBe("paused");
    expect(parseSubscriptionStatusFilter("ended")).toBe("ended");
    expect(parseSubscriptionStatusFilter("bogus")).toBe("all");
    expect(parseSubscriptionStatusFilter(null)).toBe("all");

    expect(parseSubscriptionSort("amount")).toBe("amount");
    expect(parseSubscriptionSort("next_charge")).toBe("next_charge");
    expect(parseSubscriptionSort("bogus")).toBe("next_charge");
    expect(parseSubscriptionSort(null)).toBe("next_charge");
  });

  it("writes choices into the URL while keeping other parameters", () => {
    const url = new URL("https://example.test/account/?address=GABC&status=active");
    applySubscriptionViewParams(url, { status: "paused", sort: "amount" });
    expect(url.searchParams.get("address")).toBe("GABC");
    expect(url.searchParams.get("status")).toBe("paused");
    expect(url.searchParams.get("sort")).toBe("amount");

    // Defaults are omitted instead of left in the URL.
    applySubscriptionViewParams(url, { status: "all", sort: "next_charge" });
    expect(url.searchParams.get("address")).toBe("GABC");
    expect(url.searchParams.has("status")).toBe(false);
    expect(url.searchParams.has("sort")).toBe(false);
  });
});

describe("subscription filtering and sorting (#199)", () => {
  const base = {
    merchant: "GM1",
    amount: "100",
    next_charge: 0,
  };

  it("filters by status section and understands contract-only tuples", () => {
    const mandates = [
      { ...base, id: 1, status: ["Active"] },
      { ...base, id: 2, status: ["PastDue"] },
      { ...base, id: 3, status: "Paused" },
      { ...base, id: 4, status: ["Cancelled"] },
      { ...base, id: 5, status: "Completed" },
    ];
    expect(filterMandatesByStatus(mandates, "all").map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
    expect(filterMandatesByStatus(mandates, "active").map((m) => m.id)).toEqual([1, 2]);
    expect(filterMandatesByStatus(mandates, "paused").map((m) => m.id)).toEqual([3]);
    expect(filterMandatesByStatus(mandates, "ended").map((m) => m.id)).toEqual([4, 5]);
  });

  it("sorts by next charge with the soonest first and unknown charges last", () => {
    const mandates = [
      { ...base, id: 1, next_charge: 0 },
      { ...base, id: 2, next_charge: 300 },
      { ...base, id: 3, next_charge: 100 },
      { ...base, id: 4, next_charge: 100 },
    ];
    expect(sortMandates(mandates, "next_charge").map((m) => m.id)).toEqual([3, 4, 2, 1]);
  });

  it("sorts by amount in bigint stroops, largest first, beyond safe integers", () => {
    const mandates = [
      { ...base, id: 1, amount: "100" },
      { ...base, id: 2, amount: "9007199254740992" },
      { ...base, id: 3, amount: "9007199254740993" },
    ];
    expect(sortMandates(mandates, "amount").map((m) => m.id)).toEqual([3, 2, 1]);
  });
});

describe("grouping subscriptions by merchant (#198)", () => {
  it("groups mandates under their merchant in first-seen order with totals", () => {
    const mandates = [
      { id: 1, merchant: "GMA", amount: "10000000", token: "XLM", next_charge: 0, status: "Active" },
      { id: 2, merchant: "GMB", amount: "2500000", token: "USDC", next_charge: 0, status: "Active" },
      { id: 3, merchant: "GMA", amount: "20000000", token: "XLM", next_charge: 0, status: "Active" },
    ];
    const groups = groupMandatesByMerchant(mandates, "XLM");
    expect(groups.map((group) => group.merchant)).toEqual(["GMA", "GMB"]);
    expect(groups[0]!.mandates.map((m) => m.id)).toEqual([1, 3]);
    expect(groups[0]!.count).toBe(2);
    expect(groups[0]!.totals).toEqual([{ token: "XLM", amount: 30000000n }]);
    expect(groups[1]!.totals).toEqual([{ token: "USDC", amount: 2500000n }]);
  });

  it("keeps totals separate per token and falls back to the configured token", () => {
    const mandates = [
      { id: 1, merchant: "GMA", amount: "10000000", next_charge: 0, status: "Active" },
      { id: 2, merchant: "GMA", amount: "10000000", token: "USDC", next_charge: 0, status: "Active" },
    ];
    const [group] = groupMandatesByMerchant(mandates, "XLM");
    expect(group!.totals).toEqual([
      { token: "XLM", amount: 10000000n },
      { token: "USDC", amount: 10000000n },
    ]);
  });

  it("sums totals in bigint so large amounts do not lose precision", () => {
    const mandates = [
      { id: 1, merchant: "GMA", amount: "9007199254740993", token: "XLM", next_charge: 0, status: "Active" },
      { id: 2, merchant: "GMA", amount: "9007199254740993", token: "XLM", next_charge: 0, status: "Active" },
    ];
    const [group] = groupMandatesByMerchant(mandates, "XLM");
    expect(group!.totals[0]!.amount).toBe(18014398509481986n);
  });
});
