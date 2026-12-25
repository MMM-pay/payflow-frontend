import { describe, it, expect } from "vitest";
import { buildVaultBalanceHistory } from "../src/lib/vault";

describe("buildVaultBalanceHistory", () => {
  it("builds points with deposits and charges", () => {
    const now = Date.now();
    const events = [
      { timestamp: Math.floor((now - 1000000) / 1000), type: "deposited", amount: "10000000" },
      { timestamp: Math.floor((now - 500000) / 1000), type: "charged", amount: "2000000" },
    ];
    const history = buildVaultBalanceHistory(5000000n, events, undefined, now);
    expect(history.length).toBe(2);
    expect(history[0]?.type).toBe("deposit");
    expect(history[1]?.type).toBe("charge");
  });
});
