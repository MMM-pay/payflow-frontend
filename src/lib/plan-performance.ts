import type { ApiMandate, ApiPlan } from "./api";
import { monthlyCommitment } from "./mrr";
import { planDisplayName } from "./plans";

/** Windows a merchant can pick for the per-plan performance table, in days. */
export const PERFORMANCE_WINDOWS = [30, 90, 365] as const;
export type PerformanceWindowDays = (typeof PERFORMANCE_WINDOWS)[number];

const DAY_SECONDS = 86_400;
const TERMINAL_STATUSES = new Set(["Cancelled", "Completed", "Ended"]);

export interface PlanPerformanceRow {
  planId: number;
  name: string;
  token: string;
  /** Mandates currently charging (Active only). */
  subscribers: number;
  /** Sum of the active mandates' monthly-normalised price, in smallest units. */
  mrr: bigint;
  /** Mandates that ended inside the selected window. */
  churned: number;
  /** churned / (active + churned) as a percentage, or null when there is no base. */
  churnRate: number | null;
}

/**
 * Whether a mandate's terminal event falls inside the trailing window.
 *
 * Mandates do not record a separate ended-at timestamp in the current API, so
 * the last settled charge is the best available upper bound. A terminal
 * mandate with no timestamp cannot be placed in a window and is left out
 * rather than counted as "churned today".
 */
export function churnedInWindow(
  mandate: Pick<ApiMandate, "status" | "last_charge">,
  nowSeconds: number,
  windowDays: number,
): boolean {
  if (!TERMINAL_STATUSES.has(mandate.status)) return false;
  const lastCharge = Number(mandate.last_charge);
  if (!Number.isFinite(lastCharge) || lastCharge <= 0) return false;
  const windowStart = nowSeconds - windowDays * DAY_SECONDS;
  return lastCharge >= windowStart && lastCharge <= nowSeconds;
}

/**
 * Build one row per plan with active subscribers, committed MRR and churn.
 *
 * Amounts stay bigint throughout. Active subscribers and committed MRR count
 * only mandates whose status is `Active`; paused mandates are not currently
 * billing. Churn is computed from terminal mandates in the trailing window.
 */
export function buildPlanPerformance(
  plans: ApiPlan[],
  mandates: ApiMandate[],
  nowSeconds: number,
  windowDays: number,
): PlanPerformanceRow[] {
  return plans.map((plan) => {
    const planMandates = mandates.filter((mandate) => mandate.plan_id === plan.id);
    let subscribers = 0;
    let mrr = 0n;
    let churned = 0;

    for (const mandate of planMandates) {
      if (mandate.status === "Active") {
        subscribers += 1;
        const monthly = monthlyCommitment(mandate.amount, mandate.period);
        if (monthly !== null && monthly > 0n) mrr += monthly;
      } else if (churnedInWindow(mandate, nowSeconds, windowDays)) {
        churned += 1;
      }
    }

    const base = subscribers + churned;
    const churnRate =
      base === 0 ? null : Math.round((churned / base) * 1000) / 10;

    return {
      planId: plan.id,
      name: planDisplayName(plan),
      token: plan.token,
      subscribers,
      mrr,
      churned,
      churnRate,
    };
  });
}
