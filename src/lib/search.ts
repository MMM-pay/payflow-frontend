// `/base` is the SDK without the RPC client or transaction builder: StrKey is
// a self-contained checksum helper, so importing it must not cost a bundle.
import { StrKey } from "@stellar/stellar-sdk/base";
import { routes } from "./routes";

/**
 * One place the header search can take the user. `label` is a catalog key
 * and `values` fill its placeholders, so the component can translate it.
 */
export interface SearchTarget {
  label: string;
  values?: Record<string, string>;
  href: string;
}

/** What a query looks like, decided without any network call. */
export type ParsedQuery =
  | { kind: "address"; address: string }
  | { kind: "id"; id: number }
  | { kind: "text"; text: string }
  | { kind: "empty" };

/**
 * Classify what the user typed. A `G…` account address, a number (with or
 * without a leading `#`), or free text for plan names. Anything shorter than
 * two characters of text is treated as empty so a single keystroke does not
 * search.
 */
export function parseQuery(raw: string): ParsedQuery {
  const q = raw.trim();
  if (!q) return { kind: "empty" };
  if (StrKey.isValidEd25519PublicKey(q)) return { kind: "address", address: q };
  if (StrKey.isValidMed25519PublicKey(q)) {
    // A muxed address is a base account plus an id; pages key on the base
    // account because contracts only understand `G…`.
    const raw = StrKey.decodeMed25519PublicKey(q);
    return { kind: "address", address: StrKey.encodeEd25519PublicKey(raw.subarray(0, 32)) };
  }
  const id = /^#?(\d{1,15})$/.exec(q);
  if (id) {
    const n = Number(id[1]);
    if (Number.isSafeInteger(n) && n > 0) return { kind: "id", id: n };
  }
  if (q.length < 2) return { kind: "empty" };
  return { kind: "text", text: q };
}

/**
 * Destinations for an address or an id. Plan-name results come from
 * `planTargets`, because they need the plan list.
 */
export function directTargets(query: ParsedQuery): SearchTarget[] {
  switch (query.kind) {
    case "address":
      return [
        { label: "Merchant page", href: routes.merchantPublic(query.address) },
        { label: "Subscriptions of this account", href: routes.account(query.address) },
      ];
    case "id": {
      const id = String(query.id);
      return [
        { label: "Mandate #{id}", values: { id }, href: routes.mandate(id) },
        { label: "Plan #{id}", values: { id }, href: routes.plan(id) },
      ];
    }
    default:
      return [];
  }
}

/** Plans whose name contains `text`, case-insensitively, at most `limit`. */
export function planTargets(
  plans: { id: number; name: string }[],
  text: string,
  limit = 8,
): SearchTarget[] {
  const needle = text.toLocaleLowerCase();
  return plans
    .filter((p) => p.name && p.name.toLocaleLowerCase().includes(needle))
    .slice(0, limit)
    .map((p) => ({
      label: "{name} (plan #{id})",
      values: { name: p.name, id: String(p.id) },
      href: routes.plan(p.id),
    }));
}

/**
 * The signed-in account's own mandates whose plan name or merchant address
 * contains `text`, case-insensitively, at most `limit`.
 *
 * Plan names are not on a mandate, so the caller passes the plan list it has
 * already loaded for `planTargets`; a mandate whose plan is missing from it
 * still matches on merchant.
 */
export function mandateTargets(
  mandates: { id: number; merchant: string; plan_id: number }[],
  plans: { id: number; name: string }[],
  text: string,
  limit = 8,
): SearchTarget[] {
  const needle = text.toLocaleLowerCase();
  const nameOf = new Map(plans.map((p) => [p.id, p.name]));
  return mandates
    .filter((m) => {
      const name = nameOf.get(m.plan_id) ?? "";
      return (
        (name && name.toLocaleLowerCase().includes(needle)) ||
        m.merchant.toLocaleLowerCase().includes(needle)
      );
    })
    .slice(0, limit)
    .map((m) => ({
      label: "{name} (your mandate #{id})",
      values: { name: nameOf.get(m.plan_id) ?? m.merchant, id: String(m.id) },
      href: routes.mandate(m.id),
    }));
}
