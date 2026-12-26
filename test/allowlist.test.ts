import { describe, expect, it } from "vitest";
import {
  isValidStellarAddress,
  validateAllowlistAddress,
  sortAllowlist,
  applyAllowlistAction,
} from "@/lib/allowlist";

const VALID = "G" + "A".repeat(55);

describe("isValidStellarAddress", () => {
  it("accepts a well-formed G account address", () => {
    expect(isValidStellarAddress(VALID)).toBe(true);
  });

  it("rejects contract addresses (C…)", () => {
    expect(isValidStellarAddress("CAEWTQQW3RGKV67IK2K64BNXRFUYTPNIDKSTGZULV3E3JQMQQECTBRCR")).toBe(false);
  });

  it("rejects truncated addresses", () => {
    expect(isValidStellarAddress("GAAZI4TCR")).toBe(false);
  });

  it("rejects empty string", () => {
    expect(isValidStellarAddress("")).toBe(false);
  });

  it("strips surrounding whitespace before validating", () => {
    expect(isValidStellarAddress(`  ${VALID}  `)).toBe(true);
  });
});

describe("validateAllowlistAddress", () => {
  it("returns valid for a correct address", () => {
    expect(validateAllowlistAddress(VALID)).toEqual({ valid: true });
  });

  it("returns an error for empty input", () => {
    const result = validateAllowlistAddress("   ");
    expect(result.valid).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it("returns an error for a malformed address", () => {
    const result = validateAllowlistAddress("not-an-address");
    expect(result.valid).toBe(false);
    expect(result.error).toMatch(/Stellar/);
  });
});

describe("sortAllowlist", () => {
  it("sorts entries alphabetically", () => {
    const entries = [{ address: "GZ" + "A".repeat(54) }, { address: "GA" + "A".repeat(54) }];
    const sorted = sortAllowlist(entries);
    expect(sorted[0]?.address).toBe("GA" + "A".repeat(54));
  });

  it("deduplicates entries with the same address", () => {
    const dup = [{ address: VALID }, { address: VALID }];
    expect(sortAllowlist(dup)).toHaveLength(1);
  });

  it("filters out blank entries", () => {
    expect(sortAllowlist([{ address: "" }, { address: VALID }])).toHaveLength(1);
  });
});

describe("applyAllowlistAction", () => {
  const existing = [{ address: VALID }];

  it("adds a new address", () => {
    const other = "G" + "B".repeat(55);
    const result = applyAllowlistAction(existing, "add", other);
    expect(result.some((e) => e.address === other.trim())).toBe(true);
  });

  it("does not duplicate an existing address", () => {
    const result = applyAllowlistAction(existing, "add", VALID);
    expect(result).toHaveLength(1);
  });

  it("removes an existing address", () => {
    const result = applyAllowlistAction(existing, "remove", VALID);
    expect(result).toHaveLength(0);
  });

  it("remove is a no-op for a missing address", () => {
    const other = "G" + "B".repeat(55);
    const result = applyAllowlistAction(existing, "remove", other);
    expect(result).toHaveLength(1);
  });
});
