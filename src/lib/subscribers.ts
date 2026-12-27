import type { ApiMandate } from "./api";
import { mandateStatus } from "./mandate-status";

/**
 * Status filter for a merchant's subscriber list.
 *
 * "active" keeps mandates that can still be charged (active, paused or past
 * due). "cancelled" keeps mandates that ended for any reason — cancelled by
 * the subscriber, ended by the merchant, completed, or an unknown future
 * status — so an ended mandate never disappears from both views.
 */
export type SubscriberStatusFilter = "all" | "active" | "cancelled";

export interface SubscriberFilterOptions {
  /** Plan id as a string from a `select`, or "all" for every plan. */
  plan?: string | number | "all";
  status?: SubscriberStatusFilter;
}

/** Whether a mandate is still open and chargeable. */
export function isActiveSubscriberStatus(rawStatus: unknown): boolean {
  const status = mandateStatus(rawStatus);
  return status === "Active" || status === "Paused" || status === "PastDue";
}

/**
 * Filter a merchant's mandates by plan and active/cancelled status.
 *
 * Keeps the input order so the dashboard's newest-first ordering survives the
 * filter. A plan filter that is not a finite number or "all" leaves the list
 * unchanged rather than silently dropping every row.
 */
export function filterSubscribers<
  T extends Pick<ApiMandate, "plan_id"> & { status: unknown },
>(
  mandates: readonly T[],
  options: SubscriberFilterOptions = {},
): T[] {
  const plan = options.plan ?? "all";
  const status = options.status ?? "all";
  const planId =
    plan === "all" || plan === "" ? null : Number.isFinite(Number(plan)) ? Number(plan) : null;

  return mandates.filter((mandate) => {
    if (planId !== null && mandate.plan_id !== planId) return false;
    if (status === "active") return isActiveSubscriberStatus(mandate.status);
    if (status === "cancelled") return !isActiveSubscriberStatus(mandate.status);
    return true;
  });
}
