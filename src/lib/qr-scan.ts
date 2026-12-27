import { StrKey } from "@stellar/stellar-sdk/base";

/**
 * Turn whatever a QR scanner read into a Stellar account address.
 *
 * Accepts a bare G… address (with surrounding whitespace) or a SEP-7 style
 * `web+stellar:pay` URI whose `destination` query parameter carries the
 * address. Anything else is rejected: the caller shows the message instead of
 * silently putting an invalid value into an address field.
 */
export function extractScannedAddress(raw: string): string | null {
  const text = raw.trim().replace(/^["']|["']$/g, "");
  if (!text) return null;

  let candidate = text;
  if (/^web\+stellar:/i.test(text)) {
    try {
      const query = text.slice(text.indexOf(":") + 1);
      const params = new URLSearchParams(query.split("?")[1] ?? "");
      candidate = params.get("destination")?.trim() ?? "";
    } catch {
      return null;
    }
  } else if (/^stellar:/i.test(text)) {
    try {
      const query = text.slice(text.indexOf(":") + 1);
      const params = new URLSearchParams(query.split("?")[1] ?? "");
      candidate = params.get("destination")?.trim() ?? "";
    } catch {
      return null;
    }
  }

  return StrKey.isValidEd25519PublicKey(candidate) ? candidate : null;
}
