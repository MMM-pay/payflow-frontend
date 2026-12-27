// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { PlanPerformanceTable } from "@/components/PlanPerformanceTable";
import type { ApiMandate, ApiPlan } from "@/lib/api";
import type { TokenMeta } from "@/lib/format";

const NOW = 1_800_000_000;
const DAY = 86_400;
const MONTH = 2_592_000;
const META = new Map<string, TokenMeta>([["CTOKEN", { symbol: "XLM", decimals: 7 }]]);

function plan(overrides: Partial<ApiPlan> = {}): ApiPlan {
  return {
    id: 1,
    merchant: "GMERCHANT",
    name: "Pro",
    token: "CTOKEN",
    amount: "10000000",
    period: MONTH,
    active: 1,
    ledger: 0,
    ...overrides,
  };
}

function mandate(overrides: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 1,
    subscriber: "GSUBSCRIBER",
    merchant: "GMERCHANT",
    plan_id: 1,
    amount: "10000000",
    period: MONTH,
    next_charge: NOW + DAY,
    last_charge: NOW,
    charges_made: 1,
    max_charges: 0,
    fee_bps: 100,
    status: "Active",
    token: "CTOKEN",
    ...overrides,
  };
}

afterEach(cleanup);

describe("PlanPerformanceTable", () => {
  it("announces loading while plans or mandates are still in flight", () => {
    render(<PlanPerformanceTable plans={null} mandates={null} metas={META} now={NOW} />);
    expect(screen.getByRole("status").textContent).toContain("Loading plan performance");
  });

  it("explains the empty state when the merchant has no plans", () => {
    render(<PlanPerformanceTable plans={[]} mandates={[]} metas={META} now={NOW} />);
    expect(screen.getByText("No plan performance yet")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("explains unreadable mandate terms without hiding the rest of the table", () => {
    render(
      <PlanPerformanceTable
        plans={[plan()]}
        mandates={[mandate({ amount: "not-a-number" }), mandate({ id: 2 })]}
        metas={META}
        now={NOW}
      />,
    );
    expect(
      screen.getByText(/Committed MRR could not be read for one or more active subscriptions/),
    ).toBeTruthy();
    const row = screen.getByRole("rowheader", { name: "Pro" }).closest("tr")!;
    expect(row.textContent).toContain("2");
    expect(row.textContent).toContain("1 XLM");
  });

  it("renders a labelled, keyboard-scrollable table with scoped headers and live window updates", () => {
    render(
      <PlanPerformanceTable
        plans={[plan(), plan({ id: 2, name: "Growth" })]}
        mandates={[
          mandate({ id: 1, amount: "10000000" }),
          mandate({ id: 2, amount: "10000000" }),
          mandate({ id: 3, status: "Cancelled", last_charge: NOW - 45 * DAY }),
        ]}
        metas={META}
        now={NOW}
      />,
    );

    const region = screen.getByRole("region", { name: "Plan performance table" });
    expect(region.getAttribute("tabindex")).toBe("0");
    const table = within(region).getByRole("table", {
      name: "Plan performance for the selected window",
    });
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((h) => h.textContent)).toEqual([
      "Plan",
      "Active subscribers",
      "Committed MRR",
      "Churn",
    ]);
    expect(headers.every((h) => h.getAttribute("scope") === "col")).toBe(true);
    const rowHeaders = within(table).getAllByRole("rowheader");
    expect(rowHeaders.map((h) => h.textContent)).toEqual(["Pro", "Growth"]);
    expect(rowHeaders.every((h) => h.getAttribute("scope") === "row")).toBe(true);

    const pro = within(table).getByRole("rowheader", { name: "Pro" }).closest("tr")!;
    expect(pro.textContent).toContain("2");
    expect(pro.textContent).toContain("2 XLM");
    expect(pro.textContent).toContain("33.3% (1 churned)");

    const select = screen.getByLabelText("Window") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "30" } });
    expect(within(table).getByRole("rowheader", { name: "Pro" }).closest("tr")!.textContent).toContain(
      "0% (0 churned)",
    );
  });
});
