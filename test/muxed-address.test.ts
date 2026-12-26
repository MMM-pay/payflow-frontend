import { describe, expect, it } from "vitest";
import { StrKey } from "@stellar/stellar-sdk/base";
import { baseAccountAddress, parseStellarAddress } from "@/lib/format";
import { validateRecipient } from "@/lib/payflow-core";
import { parseQuery } from "@/lib/search";

const ACCOUNT = "GAKOHW5FUKSF3SXQQWLD647RQJPOR5RZOS4ITSMWC5NPC67DEXXYU43H";

function muxedAddress(account: string, id: bigint): string {
  const raw = new Uint8Array(40);
  raw.set(StrKey.decodeEd25519PublicKey(account), 0);
  new DataView(raw.buffer).setBigUint64(32, id, false);
  return StrKey.encodeMed25519PublicKey(Buffer.from(raw));
}

describe("parseStellarAddress", () => {
  it("accepts a plain G… account", () => {
    expect(parseStellarAddress(ACCOUNT)).toEqual({
      kind: "account",
      input: ACCOUNT,
      account: ACCOUNT,
      id: null,
    });
  });

  it("decodes an M… address into its base account and id with StrKey", () => {
    const muxed = muxedAddress(ACCOUNT, 123456789012345n);
    expect(muxed.startsWith("M")).toBe(true);
    expect(parseStellarAddress(muxed)).toEqual({
      kind: "muxed",
      input: muxed,
      account: ACCOUNT,
      id: "123456789012345",
    });
    expect(baseAccountAddress(muxed)).toBe(ACCOUNT);
  });

  it("rejects checksum-invalid addresses", () => {
    // Flip the last character to break the StrKey checksum.
    const broken = `${ACCOUNT.slice(0, -1)}${ACCOUNT.endsWith("H") ? "I" : "H"}`;
    expect(parseStellarAddress(broken)).toBeNull();
    expect(parseStellarAddress("")).toBeNull();
    expect(parseStellarAddress("not an address")).toBeNull();
  });
});

describe("validateRecipient", () => {
  it("accepts plain and muxed addresses", () => {
    expect(validateRecipient(ACCOUNT)).toBeNull();
    expect(validateRecipient(muxedAddress(ACCOUNT, 7n))).toBeNull();
  });

  it("rejects an invalid address", () => {
    expect(validateRecipient("GABC")).toMatch(/not a valid Stellar account address/i);
  });
});

describe("parseQuery", () => {
  it("routes a muxed address to its base account", () => {
    const muxed = muxedAddress(ACCOUNT, 42n);
    expect(parseQuery(muxed)).toEqual({ kind: "address", address: ACCOUNT });
  });
});
