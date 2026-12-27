import { describe, expect, it } from "vitest";
import { quoteUpgrade } from "@/lib/proration";

const DAY = 86_400;
const base = { oldAmount: 10_000_000n, oldPeriod: 30 * DAY, nextCharge: 1_000_000 + 15 * DAY, now: 1_000_000 };

describe("quoteUpgrade", () => {
  it("charges the price difference for the rest of the cycle on an upgrade", () => {
    const q = quoteUpgrade({ ...base, newAmount: 30_000_000n });
    // 20_000_000 difference * half the cycle remaining.
    expect(q).toEqual({ chargedNow: 10_000_000n, nextChargeAmount: 30_000_000n, direction: "upgrade" });
  });

  it("truncates toward zero like the contract's integer division", () => {
    const q = quoteUpgrade({ ...base, newAmount: 10_000_001n, nextCharge: base.now + 1 });
    expect(q.chargedNow).toBe(0n);
    expect(q.direction).toBe("upgrade");
  });

  it("charges nothing on a downgrade or a same-price move", () => {
    expect(quoteUpgrade({ ...base, newAmount: 5_000_000n })).toMatchObject({
      chargedNow: 0n,
      nextChargeAmount: 5_000_000n,
      direction: "downgrade",
    });
    expect(quoteUpgrade({ ...base, newAmount: 10_000_000n })).toMatchObject({ chargedNow: 0n, direction: "same" });
  });

  it("charges nothing once the next charge is already due", () => {
    expect(quoteUpgrade({ ...base, newAmount: 30_000_000n, nextCharge: base.now - 10 }).chargedNow).toBe(0n);
    expect(quoteUpgrade({ ...base, newAmount: 30_000_000n, nextCharge: base.now }).chargedNow).toBe(0n);
  });

  it("caps the remaining time at one old period and survives a zero period", () => {
    const far = quoteUpgrade({ ...base, newAmount: 30_000_000n, nextCharge: base.now + 90 * DAY });
    expect(far.chargedNow).toBe(20_000_000n);
    expect(quoteUpgrade({ ...base, newAmount: 30_000_000n, oldPeriod: 0 }).chargedNow).toBe(0n);
  });
});
