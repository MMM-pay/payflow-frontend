import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  DEMO_DEPOSIT,
  DEMO_PLAN,
  contractErrorCode,
  demoConfig,
  explorerContract,
  explorerTx,
  formatXlm,
  jsonBigInt,
  splitCharge,
} from "../scripts/demo.mjs";

describe("npm run demo helpers", () => {
  it("defaults to the deployed testnet suite the app is configured for", () => {
    const cfg = demoConfig({});
    expect(cfg.passphrase).toBe("Test SDF Network ; September 2015");
    expect(cfg.subscription).toBe(DEFAULTS.subscription);
    expect(cfg.subscription).toMatch(/^C[A-Z2-7]{55}$/);
  });

  it("reads the same NEXT_PUBLIC_* variables as the app and ignores blank ones", () => {
    const cfg = demoConfig({
      NEXT_PUBLIC_SUBSCRIPTION_ID: " CABC ",
      NEXT_PUBLIC_VAULT_ID: "",
      NEXT_PUBLIC_SOROBAN_RPC_URL: "http://localhost:8000/rpc",
    });
    expect(cfg.subscription).toBe("CABC");
    expect(cfg.vault).toBe(DEFAULTS.vault);
    expect(cfg.rpcUrl).toBe("http://localhost:8000/rpc");
  });

  it("links to the explorer of the network the demo ran on", () => {
    expect(explorerTx("ab")).toBe("https://stellar.expert/explorer/testnet/tx/ab");
    expect(explorerTx("ab", "Public Global Stellar Network ; September 2015")).toBe(
      "https://stellar.expert/explorer/public/tx/ab",
    );
    expect(explorerContract("CX")).toBe("https://stellar.expert/explorer/testnet/contract/CX");
  });

  it("formats stroops as XLM without float rounding", () => {
    expect(formatXlm(10_000_000n)).toBe("1 XLM");
    expect(formatXlm(9_900_000n)).toBe("0.99 XLM");
    expect(formatXlm(1n)).toBe("0.0000001 XLM");
    expect(formatXlm(-15_000_000n)).toBe("-1.5 XLM");
  });

  it("extracts the contract error number from a simulation failure", () => {
    expect(contractErrorCode("HostError: Error(Contract, #6)\n...")).toBe(6);
    expect(contractErrorCode("account not found")).toBeNull();
  });

  it("splits a charge with the contract's floor division", () => {
    expect(splitCharge(10_000_000n, 100)).toEqual({
      merchant: 9_900_000n,
      fee: 100_000n,
      tip: 0n,
    });
    expect(splitCharge(199n, 100)).toEqual({ merchant: 198n, fee: 1n, tip: 0n });
    expect(splitCharge(99n, 100)).toEqual({ merchant: 99n, fee: 0n, tip: 0n });
    // The keeper's tip comes out of the merchant's share, after the fee.
    expect(splitCharge(10_000_000n, 100, 100)).toEqual({
      merchant: 9_801_000n,
      fee: 100_000n,
      tip: 99_000n,
    });
  });

  it("deposits enough to cover every charge the demo mandate allows", () => {
    expect(DEMO_DEPOSIT >= DEMO_PLAN.amount * BigInt(DEMO_PLAN.maxCharges)).toBe(true);
    expect(DEMO_PLAN.period).toBeGreaterThanOrEqual(60);
  });

  it("serialises bigint return values in the receipt", () => {
    expect(JSON.stringify({ id: 5n }, jsonBigInt)).toBe('{"id":"5"}');
  });
});
