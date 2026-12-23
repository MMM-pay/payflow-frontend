import type { ApiMandate, ApiPlan } from "./api";
import {
  discountBps,
  discountedAmount,
  remainingDiscountCharges,
} from "./discount";
import { normalizeMandateStatus, planDisplayName } from "./plans";

/**
 * Expected charges across a merchant's active mandates.
 *
 * Everything here is pure: the merchant dashboard passes the mandates it
 * already loaded (from the indexer or from contract state) and the component
 * renders the result. No network call happens here, so the panel keeps working
 * in contract-only mode.
 *
 * Only `Active` mandates are included. Paused, cancelled and completed
 * mandates will not charge on their stored schedule, and a capped mandate that
 * has already made every allowed charge is skipped even if the indexer still
 * reports it as active.
 */

/** Default look-ahead window for the merchant's expected charges. */
export const UPCOMING_CHARGES_WINDOW_DAYS = 30;

/**
 * Upper bound on occurrences taken from one mandate in one window.
 *
 * A demo plan can charge every minute, which would otherwise produce tens of
 * thousands of rows for a single mandate. The cap keeps the panel usable and
 * the computation bounded; it is high enough to cover daily, weekly and
 * monthly plans for the default window.
 */
export const MAX_UPCOMING_CHARGES_PER_MANDATE = 24;

export interface UpcomingCharge {
  /** Stable key for React: mandate id plus due timestamp. */
  key: string;
  mandateId: number;
  planId: number;
  planName: string;
  subscriber: string;
  /** Unix seconds the charge is due. */
  due: number;
  /** Amount in the token's smallest unit, with any discount applied. */
  amount: bigint;
  /** Token contract id, or the caller's fallback when the row omits it. */
  token: string;
}

export interface UpcomingChargeGroup {
  /** UTC calendar day, e.g. "2026-12-24". */
  day: string;
  /** Unix seconds at the start of that UTC day. */
  date: number;
  charges: UpcomingCharge[];
}

export interface UpcomingChargeTotal {
  token: string;
  total: bigint;
}

export interface BuildUpcomingChargesOptions {
  /** Unix seconds. Injectable so tests do not depend on the wall clock. */
  now?: number;
  /** How many days ahead to include. Defaults to 30. */
  windowDays?: number;
  /** Token used when a mandate row omits its own token. */
  fallbackToken?: string;
}

/**
 * Build a list of expected charges in the coming window, ordered by due time.
 *
 * Invalid rows (bad amounts, missing timing, an empty period) are skipped
 * rather than failing the whole panel: one malformed mandate must not hide the
 * other subscribers' charges.
 */
export function buildUpcomingCharges(
  mandates: readonly ApiMandate[],
  plans: readonly Pick<ApiPlan, "id" | "name">[] = [],
  options: BuildUpcomingChargesOptions = {},
): UpcomingCharge[] {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const windowDays =
    Number.isFinite(options.windowDays) && (options.windowDays ?? 0) > 0
      ? (options.windowDays as number)
      : UPCOMING_CHARGES_WINDOW_DAYS;
  const end = now + windowDays * 86_400;
  const fallbackToken = options.fallbackToken ?? "";

  const planNames = new Map<number, string>();
  for (const plan of plans) planNames.set(plan.id, planDisplayName(plan));

  const charges: UpcomingCharge[] = [];

  for (const mandate of mandates) {
    if (normalizeMandateStatus(mandate.status) !== "Active") continue;

    const nextCharge = Number(mandate.next_charge);
    const period = Number(mandate.period);
    if (!Number.isFinite(nextCharge) || nextCharge <= 0) continue;
    if (!Number.isFinite(period) || period <= 0) continue;

    let baseAmount: bigint;
    try {
      baseAmount = BigInt(mandate.amount);
    } catch {
      continue;
    }
    if (baseAmount <= 0n) continue;

    const capped = mandate.max_charges > 0;
    const remaining = capped
      ? Math.max(0, mandate.max_charges - mandate.charges_made)
      : null;
    if (remaining === 0) continue;

    // If the next charge is already overdue, advance to the first occurrence
    // that falls inside the requested window. The offset still counts against
    // the mandate's charge cap and discount.
    const firstOffset =
      nextCharge >= now ? 0 : Math.ceil((now - nextCharge) / period);

    const bps = discountBps(mandate);
    const discountLeft = remainingDiscountCharges(mandate);
    const token = mandate.token || fallbackToken;
    const planId = mandate.plan_id;
    const planName = planNames.get(planId) ?? `Plan #${planId}`;

    let taken = 0;
    for (let offset = firstOffset; taken < MAX_UPCOMING_CHARGES_PER_MANDATE; offset += 1) {
      if (remaining !== null && offset >= remaining) break;
      const due = nextCharge + offset * period;
      if (!Number.isSafeInteger(due)) break;
      if (due > end) break;
      if (due < now) continue;

      const amount =
        bps > 0 && discountLeft !== null && offset < discountLeft
          ? discountedAmount(baseAmount, bps)
          : baseAmount;

      charges.push({
        key: `${mandate.id}:${due}`,
        mandateId: mandate.id,
        planId,
        planName,
        subscriber: mandate.subscriber,
        due,
        amount,
        token,
      });
      taken += 1;
    }
  }

  return charges.sort((a, b) =>
    a.due !== b.due ? a.due - b.due : a.mandateId - b.mandateId,
  );
}

/** Group expected charges by UTC calendar day, preserving due order. */
export function groupUpcomingChargesByDay(
  charges: readonly UpcomingCharge[],
): UpcomingChargeGroup[] {
  const groups = new Map<string, UpcomingChargeGroup>();
  for (const charge of charges) {
    const day = new Date(charge.due * 1000).toISOString().slice(0, 10);
    let group = groups.get(day);
    if (!group) {
      const date = Math.floor(charge.due / 86_400) * 86_400;
      group = { day, date, charges: [] };
      groups.set(day, group);
    }
    group.charges.push(charge);
  }
  return [...groups.values()].sort((a, b) => a.date - b.date);
}

/**
 * Sum expected charges per token. Amounts in different tokens are never added
 * together: they use different decimals and units.
 */
export function summarizeUpcomingCharges(
  charges: readonly UpcomingCharge[],
): UpcomingChargeTotal[] {
  const totals = new Map<string, bigint>();
  for (const charge of charges) {
    totals.set(charge.token, (totals.get(charge.token) ?? 0n) + charge.amount);
  }
  return [...totals.entries()].map(([token, total]) => ({ token, total }));
}
