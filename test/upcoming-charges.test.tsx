// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@/i18n/provider";
import { UpcomingChargesPanel } from "@/components/UpcomingCharges";
import type { ApiMandate, ApiPlan } from "@/lib/api";
import type { TokenMeta } from "@/lib/format";

const MERCHANT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";
const SUBSCRIBER = "GAP6QFLXQD73URCC3EXU2WOQHIAREPCGMSIMKF5PFLLI5TR6HTMNDTIE";
const TOKEN = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const NOW = 1_792_000_000;
const DAY = 86_400;

const metas = new Map<string, TokenMeta>([
  [TOKEN, { symbol: "XLM", decimals: 7 }],
]);

function mandate(over: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 1,
    subscriber: SUBSCRIBER,
    merchant: MERCHANT,
    plan_id: 1,
    amount: "25000000",
    period: 30 * DAY,
    next_charge: NOW + DAY,
    last_charge: 0,
    charges_made: 0,
    max_charges: 0,
    fee_bps: 100,
    status: "Active",
    token: TOKEN,
    ...over,
  };
}

function plan(over: Partial<ApiPlan> = {}): ApiPlan {
  return {
    id: 1,
    merchant: MERCHANT,
    name: "Pro Monthly",
    token: TOKEN,
    amount: "25000000",
    period: 30 * DAY,
    active: 1,
    ledger: 0,
    ...over,
  };
}

afterEach(() => cleanup());

function renderPanel(
  mandates: ApiMandate[] | null,
  plans: ApiPlan[] = [plan()],
) {
  return render(
    <I18nProvider>
      <UpcomingChargesPanel
        mandates={mandates}
        plans={plans}
        metas={metas}
        fallbackToken={TOKEN}
        now={NOW}
      />
    </I18nProvider>,
  );
}

describe("UpcomingChargesPanel", () => {
  it("shows a loading state while mandates are still loading", () => {
    renderPanel(null);
    expect(screen.getByText(/Loading upcoming charges/i)).toBeTruthy();
  });

  it("shows an empty state when there are no upcoming charges", () => {
    renderPanel([mandate({ status: "Paused" })]);
    expect(screen.getByText("No upcoming charges")).toBeTruthy();
  });

  it("renders expected charges grouped by day with plan, subscriber and amount", () => {
    renderPanel([
      mandate({ id: 1 }),
      mandate({ id: 2, next_charge: NOW + 2 * DAY }),
    ]);

    expect(screen.getByRole("heading", { name: "Upcoming charges" })).toBeTruthy();
    expect(screen.getByText("2 expected charges")).toBeTruthy();
    expect(screen.getAllByText(/Pro Monthly/)).toHaveLength(2);
    expect(screen.getAllByText(/GAP6…DTIE/)).toHaveLength(2);
    expect(screen.getByRole("list", { name: "Expected charges calendar" })).toBeTruthy();
    expect(screen.getAllByLabelText("2.5 XLM")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Add to calendar" })).toBeTruthy();
  });

  it("uses the plan fallback name and hides the calendar action when empty", () => {
    renderPanel([mandate({ plan_id: 42 })], []);
    expect(screen.getByText(/Plan #42/)).toBeTruthy();

    cleanup();
    renderPanel([]);
    expect(screen.queryByRole("button", { name: "Add to calendar" })).toBeNull();
  });
});
