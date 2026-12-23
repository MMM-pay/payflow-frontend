import { describe, expect, it } from "vitest";
import { formatChargeNotification, isPushSupported } from "../src/lib/notifications";

describe("push notification helpers", () => {
  it("formats a charge reminder with plan, amount and an add-funds link", () => {
    const n = formatChargeNotification("Pro", "10 USDC");
    expect(n.title).toContain("Pro");
    expect(n.body).toContain("10 USDC");
    expect(n.url).toContain("add-funds");
  });

  it("reports push as unsupported outside a browser", () => {
    expect(isPushSupported()).toBe(false);
  });
});
