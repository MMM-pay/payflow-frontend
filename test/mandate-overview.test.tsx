// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MandateOverview } from "@/components/MandateOverview";
import type { ApiMandate } from "@/lib/api";

const TOKEN = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const META = { symbol: "XLM", decimals: 7 };

function mandate(overrides: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 7,
    subscriber: "GSUBSCRIBER",
    merchant: "GMERCHANT",
    plan_id: 42,
    amount: "10000000",
    period: 2_592_000,
    next_charge: Math.floor(Date.now() / 1000) + 86_400,
    last_charge: 0,
    charges_made: 0,
    max_charges: 12,
    fee_bps: 100,
    status: "Active",
    token: TOKEN,
    ended_by: null,
    ...overrides,
  };
}

afterEach(cleanup);

describe("MandateOverview (#290)", () => {
  it("shows a loading state while mandates are being read", () => {
    render(
      <MandateOverview mandates={null} balance={null} vaultToken={TOKEN} vaultMeta={META} loading />,
    );
    expect(screen.getByText(/Loading subscription overview/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows an empty state when nothing is active", () => {
    render(
      <MandateOverview
        mandates={[mandate({ status: "Paused" }), mandate({ id: 8, status: "Cancelled" })]}
        balance={0n}
        vaultToken={TOKEN}
        vaultMeta={META}
      />,
    );
    expect(screen.getByText("No active subscriptions")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows an error with a retry action", () => {
    const onRetry = vi.fn();
    render(
      <MandateOverview
        mandates={null}
        balance={null}
        vaultToken={TOKEN}
        vaultMeta={META}
        error="Could not load subscriptions."
        onRetry={onRetry}
      />,
    );
    expect(screen.getByText("Could not load subscriptions.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry overview" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders an accessible table with next charge dates and vault coverage", () => {
    const soon = Math.floor(Date.now() / 1000) + 86_400;
    const later = soon + 2_592_000;
    render(
      <MandateOverview
        mandates={[
          mandate({ id: 9, next_charge: later, amount: "100000000" }),
          mandate({ id: 7, next_charge: soon, amount: "100000000" }),
        ]}
        balance={150_000_000n}
        vaultToken={TOKEN}
        vaultMeta={META}
      />,
    );

    const region = screen.getByRole("region", { name: "Subscription overview table" });
    expect(region.tabIndex).toBe(0);
    const table = screen.getByRole("table");
    const headers = Array.from(table.querySelectorAll("thead th"));
    expect(headers.map((header) => header.textContent)).toEqual([
      "Subscription", "Next charge", "Amount", "Vault coverage",
    ]);
    expect(headers.every((header) => header.getAttribute("scope") === "col")).toBe(true);

    const rows = within(table).getAllByRole("row").slice(1);
    // Soonest charge first: #7 is covered, #9 is short afterwards.
    expect(within(rows[0]!).getByRole("link", { name: "Open subscription #7" }).getAttribute("href")).toBe("/mandates?id=7");
    expect(within(rows[0]!).getByText("Covered")).toBeTruthy();
    expect(within(rows[1]!).getByRole("link", { name: "Open subscription #9" }).getAttribute("href")).toBe("/mandates?id=9");
    expect(within(rows[1]!).getByLabelText("5 XLM")).toBeTruthy();
    expect(within(rows[1]!).getByText("Short by")).toBeTruthy();
    // Amounts stay monospaced and right-aligned; theme tokens are used.
    const amountCell = within(rows[0]!).getByLabelText("10 XLM").closest("td")!;
    expect(amountCell.className).toContain("text-right");
    expect(amountCell.className).toContain("font-mono");
    expect(table.className).not.toMatch(/#[0-9a-f]{3,6}/i);
  });
});
