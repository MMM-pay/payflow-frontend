import type { ApiMandate, ApiPlan } from "./api";

/**
 * Net revenue split by settlement token.
 *
 * The indexer's per-plan stats carry `total_collected` in the token's
 * smallest unit, which is the authoritative figure when available. Contract-
 * only mode has no charge history, so it falls back to multiplying each
 * mandate's price by the charges it settled and applying its frozen fee rate.
 * That fallback is labelled `estimated` so the dashboard never presents it as
 * ledger-exact.
 */
export interface TokenRevenueRow {
  token: string;
  /** Net revenue in the token's smallest unit. */
  net: bigint;
  /** Gross charged, only when every contribution came from the fallback estimate. */
  gross: bigint | null;
  /** Protocol fee, only when every contribution came from the fallback estimate. */
  fee: bigint | null;
  /** Settled charges, only when every contribution came from the fallback estimate. */
  charges: number | null;
  /** Portion of total net revenue, 0–100 rounded to two decimals. */
  share: number;
  /** True when any figure was derived from mandates rather than backend totals. */
  estimated: boolean;
}

interface PlanStatsLike {
  total_collected?: string;
}

interface Accumulator {
  token: string;
  net: bigint;
  gross: bigint;
  fee: bigint;
  charges: number;
  authoritative: boolean;
  estimated: boolean;
}

function integerString(value: unknown): bigint | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return BigInt(trimmed);
}

function estimateFromMandates(
  mandates: readonly ApiMandate[],
): { gross: bigint; fee: bigint; net: bigint; charges: number } {
  let gross = 0n;
  let fee = 0n;
  let charges = 0;
  for (const mandate of mandates) {
    const amount = integerString(mandate.amount) ?? 0n;
    const made = Number.isFinite(mandate.charges_made)
      ? Math.max(0, Math.trunc(mandate.charges_made))
      : 0;
    const grossPart = amount * BigInt(made);
    const feeBps = Number.isFinite(mandate.fee_bps)
      ? BigInt(Math.max(0, Math.min(10_000, Math.trunc(mandate.fee_bps))))
      : 0n;
    const feePart = (grossPart * feeBps) / 10_000n;
    gross += grossPart;
    fee += feePart;
    charges += made;
  }
  return { gross, fee, net: gross - fee, charges };
}

/**
 * Build one row per settlement token present in the merchant's catalogue.
 *
 * Tokens with zero revenue are kept while they still have a plan, so a
 * multi-token merchant can see a token that has not earned yet instead of
 * wondering whether it was left out.
 */
export function revenueByToken(
  plans: readonly ApiPlan[],
  planStats: Record<number, PlanStatsLike | null | undefined>,
  mandates: readonly ApiMandate[] | null | undefined,
): TokenRevenueRow[] {
  const rows = new Map<string, Accumulator>();
  const ensure = (token: string): Accumulator => {
    let row = rows.get(token);
    if (!row) {
      row = {
        token,
        net: 0n,
        gross: 0n,
        fee: 0n,
        charges: 0,
        authoritative: false,
        estimated: false,
      };
      rows.set(token, row);
    }
    return row;
  };

  const allMandates = mandates ?? [];
  const planIds = new Set<number>();

  for (const plan of plans) {
    if (!plan.token) continue;
    planIds.add(plan.id);
    const row = ensure(plan.token);
    const collected = integerString(planStats[plan.id]?.total_collected);
    if (collected !== null) {
      row.net += collected;
      row.authoritative = true;
      continue;
    }
    const part = estimateFromMandates(
      allMandates.filter((m) => m.plan_id === plan.id),
    );
    row.gross += part.gross;
    row.fee += part.fee;
    row.net += part.net;
    row.charges += part.charges;
    row.estimated = true;
  }

  // Mandates whose plan is not in the loaded catalogue still carry a token
  // (indexer rows may omit it, contract rows always include it).
  for (const mandate of allMandates) {
    if (planIds.has(mandate.plan_id)) continue;
    const token = mandate.token?.trim();
    if (!token) continue;
    const row = ensure(token);
    const part = estimateFromMandates([mandate]);
    row.gross += part.gross;
    row.fee += part.fee;
    row.net += part.net;
    row.charges += part.charges;
    row.estimated = true;
  }

  const total = [...rows.values()].reduce((sum, row) => sum + row.net, 0n);
  return [...rows.values()]
    .map((row): TokenRevenueRow => {
      // If an authoritative total is mixed with an estimate, gross/fee/charges
      // would only cover part of the row; hide them rather than show a
      // partial figure that looks complete.
      const partial = row.authoritative;
      return {
        token: row.token,
        net: row.net,
        gross: partial ? null : row.gross,
        fee: partial ? null : row.fee,
        charges: partial ? null : row.charges,
        share: total > 0n ? Number((row.net * 10_000n) / total) / 100 : 0,
        estimated: row.estimated,
      };
    })
    .sort((a, b) => {
      if (a.net === b.net) return a.token.localeCompare(b.token);
      return a.net > b.net ? -1 : 1;
    });
}
