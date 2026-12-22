import { describe, expect, it } from "vitest";
import { extractScannedAddress } from "@/lib/qr-scan";

const ADDRESS = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

describe("extractScannedAddress (#194)", () => {
  it("accepts a valid Stellar address with surrounding whitespace", () => {
    expect(extractScannedAddress(`  ${ADDRESS}  `)).toBe(ADDRESS);
    expect(extractScannedAddress(`"${ADDRESS}"`)).toBe(ADDRESS);
  });

  it("reads the destination from a SEP-7 payment URI", () => {
    expect(extractScannedAddress(`web+stellar:pay?destination=${ADDRESS}&amount=1`)).toBe(ADDRESS);
    expect(extractScannedAddress(`stellar:${ADDRESS}`)).toBeNull();
  });

  it("rejects empty, malformed and non-address values", () => {
    expect(extractScannedAddress("")).toBeNull();
    expect(extractScannedAddress("https://example.com")).toBeNull();
    expect(extractScannedAddress("GNOTANADDRESS")).toBeNull();
  });
});
