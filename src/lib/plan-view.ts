/**
 * Which plans the merchant's plan panel shows.
 *
 * Deactivated plans are hidden by default so the active listing stays useful;
 * the merchant can switch to the archive and the choice is remembered in
 * localStorage on this browser.
 */
export type PlanView = "active" | "archive";

/** localStorage key for the remembered plan view. */
export const PLAN_VIEW_STORAGE_KEY = "payflow:merchant:plan-view";

/** Only the exact archive value hides the active list; anything else is safe. */
export function parsePlanView(raw: string | null | undefined): PlanView {
  return raw === "archive" ? "archive" : "active";
}

/** Minimal storage surface so this logic can be tested without a browser. */
export interface PlanViewStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Stored choice, or the active view when storage is blocked or empty. */
export function readPlanView(storage: PlanViewStorage | null | undefined): PlanView {
  if (!storage) return "active";
  try {
    return parsePlanView(storage.getItem(PLAN_VIEW_STORAGE_KEY));
  } catch {
    // Private mode or disabled storage: keep the default view.
    return "active";
  }
}

/** Persist the merchant's choice; storage failures never stop the toggle. */
export function writePlanView(
  storage: PlanViewStorage | null | undefined,
  view: PlanView,
): void {
  if (!storage) return;
  try {
    storage.setItem(PLAN_VIEW_STORAGE_KEY, view);
  } catch {
    // The toggle still works for this page load.
  }
}
