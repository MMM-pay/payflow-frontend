import { mandateGroup, type MandateGroupKey } from "./mandate-status";

/**
 * View controls for the subscriber's subscription list.
 *
 * Status filtering and sorting are pure functions over the loaded mandates so
 * they work in both API mode and contract-only mode. Amount comparisons stay
 * in bigint stroops, never floating point.
 */

export type SubscriptionStatusFilter = "all" | MandateGroupKey;
export type SubscriptionSort = "next_charge" | "amount";

const DEFAULT_SUBSCRIPTION_STATUS_FILTER: SubscriptionStatusFilter = "all";
const DEFAULT_SUBSCRIPTION_SORT: SubscriptionSort = "next_charge";

/** Read ?status= from the URL; unknown values fall back to "all". */
export function parseSubscriptionStatusFilter(
  raw: string | null | undefined,
): SubscriptionStatusFilter {
  if (raw === "active" || raw === "paused" || raw === "ended") return raw;
  return DEFAULT_SUBSCRIPTION_STATUS_FILTER;
}

/** Read ?sort= from the URL; unknown values fall back to next charge. */
export function parseSubscriptionSort(raw: string | null | undefined): SubscriptionSort {
  return raw === "amount" ? "amount" : DEFAULT_SUBSCRIPTION_SORT;
}

/**
 * Write the subscription view choices into an existing URL while keeping
 * other parameters (such as ?address=) intact. Defaults are omitted so a
 * shared link stays short and a reload reproduces the same view.
 */
export function applySubscriptionViewParams(
  url: URL,
  view: { status: SubscriptionStatusFilter; sort: SubscriptionSort },
): void {
  if (view.status === DEFAULT_SUBSCRIPTION_STATUS_FILTER) {
    url.searchParams.delete("status");
  } else {
    url.searchParams.set("status", view.status);
  }
  if (view.sort === DEFAULT_SUBSCRIPTION_SORT) {
    url.searchParams.delete("sort");
  } else {
    url.searchParams.set("sort", view.sort);
  }
}

/** Keep only the mandates in the chosen status section. */
export function filterMandatesByStatus<T extends { status: unknown }>(
  mandates: readonly T[],
  filter: SubscriptionStatusFilter,
): T[] {
  if (filter === "all") return [...mandates];
  return mandates.filter((mandate) => mandateGroup(mandate.status) === filter);
}

/** Parse an amount string into stroops without ever going through Number. */
function amountStroops(raw: string | null | undefined): bigint {
  try {
    return BigInt(raw ?? "0");
  } catch {
    return 0n;
  }
}

/**
 * Sort mandates by soonest next charge or largest amount.
 *
 * Ties keep their input order (Array.prototype.sort is stable), so the
 * default backend or contract order is preserved when two mandates compare
 * equal. A mandate with no next charge (0, for example an ended one) sorts
 * after dated ones.
 */
export function sortMandates<T extends { next_charge: number; amount: string }>(
  mandates: readonly T[],
  sort: SubscriptionSort,
): T[] {
  const result = [...mandates];
  if (sort === "amount") {
    result.sort((a, b) => {
      const aAmount = amountStroops(a.amount);
      const bAmount = amountStroops(b.amount);
      return aAmount > bAmount ? -1 : aAmount < bAmount ? 1 : 0;
    });
    return result;
  }
  result.sort((a, b) => {
    const aNext = a.next_charge > 0 ? a.next_charge : Number.POSITIVE_INFINITY;
    const bNext = b.next_charge > 0 ? b.next_charge : Number.POSITIVE_INFINITY;
    if (aNext === bNext) return 0;
    return aNext < bNext ? -1 : 1;
  });
  return result;
}

/** One token's summed amount for a merchant, kept in bigint stroops. */
interface MerchantTotal {
  token: string;
  amount: bigint;
}

/** Mandates from one merchant together with their totals. */
export interface MerchantGroup<T> {
  merchant: string;
  mandates: T[];
  count: number;
  totals: MerchantTotal[];
}

/**
 * Group mandates under merchant headings.
 *
 * Merchants appear in the order their first mandate appears, and mandates
 * keep the order given (the sort above is applied first). Totals are summed
 * per token in bigint stroops, so mandates in different tokens never get
 * added together as if they were the same money.
 */
export function groupMandatesByMerchant<
  T extends { merchant: string; amount: string; token?: string },
>(mandates: readonly T[], defaultToken: string): MerchantGroup<T>[] {
  const groups = new Map<string, MerchantGroup<T>>();
  for (const mandate of mandates) {
    let group = groups.get(mandate.merchant);
    if (!group) {
      group = {
        merchant: mandate.merchant,
        mandates: [],
        count: 0,
        totals: [],
      };
      groups.set(mandate.merchant, group);
    }
    group.mandates.push(mandate);
    group.count += 1;
    const token = mandate.token || defaultToken;
    const amount = amountStroops(mandate.amount);
    const total = group.totals.find((entry) => entry.token === token);
    if (total) {
      total.amount += amount;
    } else {
      group.totals.push({ token, amount });
    }
  }
  return [...groups.values()];
}
