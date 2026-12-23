import { describe, expect, it } from "vitest";
import { routes } from "@/lib/routes";

describe("routes", () => {
  it("builds static routes", () => {
    expect(routes.home()).toBe("/");
    expect(routes.subscribe()).toBe("/subscribe");
    expect(routes.catalogue()).toBe("/subscribe/");
    expect(routes.account()).toBe("/account");
    expect(routes.merchant()).toBe("/merchant");
    expect(routes.status()).toBe("/status");
  });

  it("builds plan and mandate routes", () => {
    expect(routes.plan(12)).toBe("/plans/12");
    expect(routes.plan("12")).toBe("/plans/12");
    expect(routes.mandate(7)).toBe("/mandates/?id=7");
    expect(routes.subscribe(12)).toBe("/subscribe/?plan=12");
  });

  it("encodes addresses in account and public merchant routes", () => {
    expect(routes.account("GA+BC/D")).toBe("/account/?address=GA%2BBC%2FD");
    expect(routes.merchantPublic("G ABC")).toBe("/m/?address=G%20ABC");
  });

  it("encodes both values in a receipt route", () => {
    expect(routes.receipt("ab/cd+ef", 5)).toBe(
      "/receipt/?tx=ab%2Fcd%2Bef&mandate=5",
    );
    expect(routes.receipt("tx-1", "m 2")).toBe(
      "/receipt/?tx=tx-1&mandate=m%202",
    );
  });

  it("never includes a hard-coded base path", () => {
    const all = [
      routes.home(),
      routes.subscribe(1),
      routes.account("G"),
      routes.merchant(),
      routes.merchantPublic("G"),
      routes.plan(1),
      routes.mandate(1),
      routes.receipt("tx", 1),
      routes.status(),
    ];
    for (const path of all) {
      expect(path.startsWith("/")).toBe(true);
      expect(path).not.toContain("/payflow-frontend");
    }
  });
});
