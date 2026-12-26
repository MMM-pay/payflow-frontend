import type { ApiMandate } from "./api";
import { nextChargeAmount } from "./discount";
import { mandateGroup, mandateStatus, type MandateGroupKey } from "./mandate-status";

/**
 * One row of the subscriber's active-subscription overview.
 *
 * The overview answers three questions in one place: which subscriptions are
 * still running, when each one charges next, and whether the vault covers that
 * charge. Everything stays in the token's smallest unit as a bigint; the view
 * formats it.
 */
interface MandateOverviewRow {
  mandate: ApiMandate;
  /** Normalised status name ("Active", "PastDue", …). */
  status: string;
  group: MandateGroupKey;
  /** Unix seconds of the next charge, or null when the mandate has no date. */
  nextCharge: number | null;
  /** What the next charge will debit, in smallest units. */
  amount: bigint;
  /** Whether the mandate is denominated in the vault's token. */
  sameToken: boolean;
  /** "unknown" when the balance or token is not known yet. */
  coverage: "covered" | "short" | "unknown";
  /** How much this charge falls short of the remaining vault balance. */
  shortfall: bigint;
}

interface MandateOverview {
  /** Active (and past-due) mandates, soonest charge first. */
  rows: MandateOverviewRow[];
  /** Vault balance in the vault's token, or null while loading/unknown. */
  balance: bigint | null;
  /** Sum of the next charges denominated in the vault's token. */
  committed: bigint;
  /** Portion of `committed` the balance can cover. */
  covered: bigint;
  /** Portion of `committed` the balance cannot cover. */
  shortfall: bigint;
}

/**
 * Aggregate a subscriber's active mandates with their next-charge dates and
 * vault coverage.
 *
 * Only mandates in the active group are listed: a past-due mandate is still
 * running and belongs here, while paused and ended mandates are not due to
 * charge. Coverage is allocated in charge order (soonest first), so a vault
 * that cannot cover every next charge shows exactly which ones fall short.
 * Mandates in another token cannot be paid from this vault, so their coverage
 * stays "unknown" rather than a misleading "short".
 */
export function buildMandateOverview(
  mandates: readonly ApiMandate[] | null,
  balance: bigint | null,
  vaultToken?: string,
): MandateOverview {
  if (mandates === null) {
    return { rows: [], balance, committed: 0n, covered: 0n, shortfall: 0n };
  }

  const active = mandates
    .filter((mandate) => mandateGroup(mandate.status) === "active")
    .map((mandate) => {
      const status = mandateStatus(mandate.status);
      const nextCharge =
        Number.isFinite(mandate.next_charge) && mandate.next_charge > 0
          ? mandate.next_charge
          : null;
      const sameToken =
        !vaultToken || !mandate.token || mandate.token === vaultToken;
      let amount = 0n;
      try {
        amount = nextChargeAmount(mandate) ?? BigInt(mandate.amount);
      } catch {
        // A malformed amount from an untrusted source must not blank the view.
      }
      if (amount < 0n) amount = 0n;
      return { mandate, status, nextCharge, amount, sameToken };
    })
    .sort((a, b) => {
      if (a.nextCharge === null && b.nextCharge === null) {
        return a.mandate.id - b.mandate.id;
      }
      if (a.nextCharge === null) return 1;
      if (b.nextCharge === null) return -1;
      if (a.nextCharge !== b.nextCharge) return a.nextCharge - b.nextCharge;
      return a.mandate.id - b.mandate.id;
    });

  let remaining = balance;
  let committed = 0n;
  let covered = 0n;
  let shortfall = 0n;

  const rows: MandateOverviewRow[] = active.map(({ mandate, status, nextCharge, amount, sameToken }) => {
    let coverage: MandateOverviewRow["coverage"] = "unknown";
    let rowShortfall = 0n;
    if (amount > 0n && sameToken && remaining !== null) {
      committed += amount;
      rowShortfall = amount > remaining ? amount - remaining : 0n;
      const coveredNow = amount - rowShortfall;
      covered += coveredNow;
      shortfall += rowShortfall;
      coverage = rowShortfall > 0n ? "short" : "covered";
      remaining = remaining > amount ? remaining - amount : 0n;
    }
    return {
      mandate,
      status,
      group: mandateGroup(mandate.status),
      nextCharge,
      amount,
      sameToken,
      coverage,
      shortfall: rowShortfall,
    };
  });

  return { rows, balance, committed, covered, shortfall };
}
