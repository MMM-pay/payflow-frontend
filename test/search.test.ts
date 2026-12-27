import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { directTargets, mandateTargets, parseQuery, planTargets } from "@/lib/search";
import en from "@/i18n/en.json";
import fr from "@/i18n/fr.json";

describe("header search", () => {
  const address = Keypair.random().publicKey();

  it("classifies addresses, ids and text", () => {
    expect(parseQuery(`  ${address} `)).toEqual({ kind: "address", address });
    expect(parseQuery("42")).toEqual({ kind: "id", id: 42 });
    expect(parseQuery("#7")).toEqual({ kind: "id", id: 7 });
    expect(parseQuery("pro")).toEqual({ kind: "text", text: "pro" });
  });

  it("treats blank, zero and one-letter queries as empty", () => {
    expect(parseQuery("   ").kind).toBe("empty");
    expect(parseQuery("0").kind).toBe("empty");
    expect(parseQuery("a").kind).toBe("empty");
  });

  it("does not take a malformed G address for an address", () => {
    // Change the last character to a *different* one: `Keypair.random()`
    // sometimes ends in `A`, and rebuilding the same string would leave the
    // checksum intact and assert nothing.
    const other = address.endsWith("A") ? "B" : "A";
    expect(parseQuery(`${address.slice(0, -1)}${other}`).kind).not.toBe("address");
  });

  it("links an address to the merchant page and the account", () => {
    expect(directTargets(parseQuery(address)).map((t) => t.href)).toEqual([
      `/m/?address=${address}`,
      `/account/?address=${address}`,
    ]);
  });

  it("links an id to the mandate and the plan", () => {
    expect(directTargets(parseQuery("12")).map((t) => t.href)).toEqual(["/mandates/?id=12", "/plans/12"]);
  });

  it("matches plan names case-insensitively, capped at the limit", () => {
    const plans = [
      { id: 1, name: "Pro monthly" },
      { id: 2, name: "Basic" },
      { id: 3, name: "PRO yearly" },
      { id: 4, name: "" },
    ];
    expect(planTargets(plans, "pro").map((t) => t.href)).toEqual(["/plans/1", "/plans/3"]);
    expect(planTargets(plans, "pro", 1)).toHaveLength(1);
    expect(planTargets(plans, "zzz")).toEqual([]);
  });

  describe("the reader's own mandates", () => {
    const plans = [
      { id: 1, name: "Pro monthly" },
      { id: 2, name: "Basic" },
    ];
    const merchant = Keypair.random().publicKey();
    const mandates = [
      { id: 10, merchant, plan_id: 1 },
      { id: 11, merchant, plan_id: 2 },
      { id: 12, merchant, plan_id: 99 },
    ];

    it("matches a mandate by its plan name, case-insensitively", () => {
      expect(mandateTargets(mandates, plans, "pro").map((t) => t.href)).toEqual([
        "/mandates/?id=10",
      ]);
      expect(mandateTargets(mandates, plans, "PRO").map((t) => t.href)).toEqual([
        "/mandates/?id=10",
      ]);
    });

    it("matches every mandate of a merchant by address", () => {
      expect(mandateTargets(mandates, plans, merchant).map((t) => t.href)).toEqual([
        "/mandates/?id=10",
        "/mandates/?id=11",
        "/mandates/?id=12",
      ]);
      expect(
        mandateTargets(mandates, plans, merchant.slice(0, 6).toLowerCase()),
      ).toHaveLength(3);
    });

    it("still matches a mandate whose plan is missing from the list, and names it by merchant", () => {
      const [only] = mandateTargets([mandates[2]!], plans, merchant);
      expect(only!.href).toBe("/mandates/?id=12");
      expect(only!.values).toEqual({ name: merchant, id: "12" });
    });

    it("caps results at the limit and matches nothing on a miss", () => {
      expect(mandateTargets(mandates, plans, merchant, 2)).toHaveLength(2);
      expect(mandateTargets(mandates, plans, "zzz")).toEqual([]);
    });

    it("searches no mandates when the reader has none", () => {
      expect(mandateTargets([], plans, "pro")).toEqual([]);
    });
  });

  it("has every result label in both catalogs", () => {
    const labels = [
      ...directTargets(parseQuery(address)),
      ...directTargets(parseQuery("1")),
      ...planTargets([{ id: 1, name: "Pro" }], "pro"),
      ...mandateTargets([{ id: 10, merchant: address, plan_id: 1 }], [{ id: 1, name: "Pro" }], "pro"),
    ].map((t) => t.label);
    for (const label of labels) {
      expect(en).toHaveProperty([label]);
      expect(fr).toHaveProperty([label]);
    }
  });
});
