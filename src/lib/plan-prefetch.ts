import { api, type ApiMandate, type ApiPlan } from "./api";
import { chainMandatesFor, chainPlans, planChargeRow, type PlanCharge } from "./chain";
import { config } from "./config";

/**
 * Data the plan detail page needs, shared by the page and the hover prefetch.
 *
 * A plan detail page reads the plan, its merchant's mandates and the charges
 * on those mandates — three round trips when the indexer is reachable, and
 * several RPC simulations in contract-only mode. Prefetching that work on a
 * pointer hover or keyboard focus lets the click render from memory instead of
 * starting the wait. The cache is short lived like the API and plan caches it
 * sits on, and in-flight promises are shared so hovering a card twice (or
 * moving focus into it) never starts duplicate requests.
 */
export interface PlanDetail {
  plan: ApiPlan | null;
  direct: boolean;
  charges: PlanCharge[];
}

const PLAN_DETAIL_TTL_MS = 30_000;

interface CacheEntry {
  detail: PlanDetail;
  storedAt: number;
}

const cache = new Map<number, CacheEntry>();
const inFlight = new Map<number, Promise<PlanDetail>>();

/** Exported for tests. */
export function clearPlanDetailCache(): void {
  cache.clear();
  inFlight.clear();
}

/**
 * Whether this device can hover at all. A touch-first screen reports
 * `(hover: none)`, so simply touching a card must not trigger prefetch
 * requests. Environments without `matchMedia` (jsdom, old browsers) keep the
 * focus/hover behaviour and are treated as hover-capable.
 */
export function allowsHoverPrefetch(win: Window | undefined = typeof window === "undefined" ? undefined : window): boolean {
  if (!win || typeof win.matchMedia !== "function") return true;
  try {
    return win.matchMedia("(hover: hover)").matches;
  } catch {
    return true;
  }
}

async function fetchPlanDetail(planId: number): Promise<PlanDetail> {
  let plan: ApiPlan | null = null;
  let direct = false;
  const plansRes = await api.plans();
  if (plansRes) {
    plan = plansRes.plans.find((p) => p.id === planId) ?? null;
  } else {
    // No indexer: enumerate straight from the registry.
    const fallback = await chainPlans(config.readSource);
    plan = fallback.find((p) => p.id === planId) ?? null;
    direct = true;
  }

  if (!plan) return { plan: null, direct, charges: [] };

  // The charge history is supporting detail: a plan that was found must still
  // render when its mandates or charges cannot be read, otherwise the page
  // answers 404 for a plan that exists.
  const found = plan;
  const charges = await planChargeRows(found).catch(() => [] as PlanCharge[]);
  return { plan: found, direct, charges };
}

/** Recent charges across a plan's mandates, newest first. */
async function planChargeRows(plan: ApiPlan): Promise<PlanCharge[]> {
  let mandates: ApiMandate[] = [];
  const mandatesRes = await api.mandatesFor(plan.merchant);
  if (mandatesRes) {
    mandates = mandatesRes.mandates.filter((m) => m.plan_id === plan.id);
  } else {
    const fallback = await chainMandatesFor(config.readSource, plan.merchant);
    mandates = fallback.filter((m) => m.plan_id === plan.id);
  }
  const subscriberByMandate = new Map(mandates.map((m) => [m.id, m.subscriber]));
  const settled = await Promise.allSettled(mandates.map((m) => api.charges(m.id)));
  const rows: PlanCharge[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled" && r.value) {
      for (const c of r.value.charges) {
        rows.push(planChargeRow(c, subscriberByMandate.get(c.mandate_id) ?? ""));
      }
    }
  }
  rows.sort((a, b) => b.ledger - a.ledger);
  return rows.slice(0, 20);
}

/**
 * Read a plan page's data, reusing a fresh prefetch or joining an in-flight
 * one. `now` is injectable so the TTL can be tested without fake timers.
 */
export function loadPlanDetail(planId: number, now: number = Date.now()): Promise<PlanDetail> {
  const cached = cache.get(planId);
  if (cached && now - cached.storedAt < PLAN_DETAIL_TTL_MS) return Promise.resolve(cached.detail);
  const pending = inFlight.get(planId);
  if (pending) return pending;

  const promise = fetchPlanDetail(planId)
    .then((detail) => {
      cache.set(planId, { detail, storedAt: Date.now() });
      return detail;
    })
    .finally(() => {
      inFlight.delete(planId);
    });
  inFlight.set(planId, promise);
  return promise;
}

/**
 * The plan page's own read: consume a prefetched entry once, or fetch fresh.
 * It does not store its own result, so a later visit still sees current
 * contract/API state rather than a page-lifetime cache.
 */
export function takePlanDetail(planId: number): Promise<PlanDetail> {
  const cached = cache.get(planId);
  if (cached) {
    cache.delete(planId);
    if (Date.now() - cached.storedAt < PLAN_DETAIL_TTL_MS) return Promise.resolve(cached.detail);
  }
  const pending = inFlight.get(planId);
  if (pending) return pending.then((detail) => {
    cache.delete(planId);
    return detail;
  });
  return fetchPlanDetail(planId);
}

/**
 * Warm the plan detail cache without blocking the hover or focus handler.
 * Errors are ignored: a failed prefetch must never surface as a page error,
 * and the real navigation will retry and report it.
 */
export function prefetchPlanDetail(planId: number): void {
  if (!Number.isFinite(planId)) return;
  void loadPlanDetail(planId).catch(() => undefined);
}
