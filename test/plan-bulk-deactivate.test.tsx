// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PlanPageClient } from "../src/app/plans/[id]/PlanPageClient";

const wallet = vi.hoisted(() => ({
  address: "GMERCHANT",
  connecting: false,
  error: null as string | null,
  networkMismatch: false,
  walletNetwork: null as string | null,
  connect: vi.fn(),
  disconnect: vi.fn(),
  signXdr: vi.fn(),
}));

const apiMock = vi.hoisted(() => ({
  plans: vi.fn().mockResolvedValue({
    plans: [
      {
        id: 1,
        merchant: "GMERCHANT",
        name: "Test Plan",
        token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
        amount: "10000000",
        period: 86400,
        active: 1,
        ledger: 100,
      },
    ],
  }),
  mandatesFor: vi.fn().mockResolvedValue({
    mandates: [
      {
        id: 101,
        subscriber: "GSUBSCRIBER1",
        merchant: "GMERCHANT",
        plan_id: 1,
        amount: "10000000",
        period: 86400,
        next_charge: 1000,
        last_charge: 0,
        charges_made: 0,
        max_charges: 0,
        fee_bps: 100,
        status: "Active",
      },
    ],
  }),
  cancelAllPlanMandates: vi.fn().mockResolvedValue(true),
}));

vi.mock("@/lib/wallet", () => ({ useWallet: () => wallet }));
vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/lazy-payflow", () => ({
  payflow: { feeBps: vi.fn().mockResolvedValue(100) },
}));

afterEach(cleanup);

describe("PlanPageClient Bulk Deactivate Mandates", () => {
  it("renders bulk deactivate button and opens confirmation dialog with count", async () => {
    render(<PlanPageClient planId="1" />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Deactivate all active mandates" })).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: "Deactivate all active mandates" }));

    expect(
      screen.getByRole("dialog", { name: /Deactivate all active mandates for Test Plan/ }),
    ).toBeTruthy();
    expect(await screen.findByText(/Active mandates to cancel: 1/)).toBeTruthy();
  });
});
