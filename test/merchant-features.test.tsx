// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import MerchantPage from "@/app/merchant/page";
import type { ApiMandate } from "@/lib/api";

const MERCHANT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";
const SUB_A = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const SUB_B = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBWHF";
const SUB_C = "GCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCWHF";
const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

const wallet = vi.hoisted(() => ({
  address: null as string | null,
  connecting: false,
  error: null as string | null,
  networkMismatch: false,
  walletNetwork: null as string | null,
  connect: vi.fn(),
  disconnect: vi.fn(),
  signXdr: vi.fn(),
}));

const apiMock = vi.hoisted(() => ({
  isConfigured: vi.fn(() => true),
  plans: vi.fn(),
  mandatesFor: vi.fn(),
  unpaidMandates: vi.fn(),
  merchantSummary: vi.fn(),
  merchantRevenue: vi.fn(),
  merchantChurn: vi.fn(),
  merchantCohortRetention: vi.fn(),
  planStats: vi.fn(),
  chargeAttempts: vi.fn(),
  stream: vi.fn(),
  webhooks: vi.fn(),
  addWebhook: vi.fn(),
  deleteWebhook: vi.fn(),
  testWebhook: vi.fn(),
}));

const payflowMock = vi.hoisted(() => ({
  feeBps: vi.fn(),
  createPlan: vi.fn(),
  setPlanActive: vi.fn(),
  supportsPlanRename: vi.fn().mockResolvedValue(false),
  charge: vi.fn(),
  endMandate: vi.fn(),
  merchantPlanCount: vi.fn(),
  deactivatePage: vi.fn(),
  vaultBalance: vi.fn(),
  getProfile: vi.fn(),
  getMandate: vi.fn(),
}));

const chainMock = vi.hoisted(() => ({
  MERCHANT_MANDATE_PAGE_SIZE: 50,
  chainMandatesFor: vi.fn(),
  chainMerchantMandatesPage: vi.fn(async () => ({ rows: [], total: 0 })),
  chainMerchantSummary: vi.fn(),
  chainPlansOf: vi.fn(),
  chainPlanSubscriberCount: vi.fn(),
  chainUnpaidMandates: vi.fn(async () => []),
  endable: vi.fn((m: { status: string }) => m.status === "Active" || m.status === "Paused"),
  mandateFunding: vi.fn(() => ({ status: "funded", shortfall: 0n })),
  mergeMandates: vi.fn((a: ApiMandate[], b: ApiMandate[]) => [...a, ...b]),
}));

vi.mock("@/lib/wallet", () => ({ useWallet: () => wallet }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { api: apiMock, checkWebhookUrl: actual.checkWebhookUrl };
});
vi.mock("@/lib/payflow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/payflow")>();
  return {
    payflow: payflowMock,
    MAX_NAME_LEN: 64,
    MAX_PAGE: actual.MAX_PAGE,
    nameByteLength: (n: string) => n.length,
    mandateSupportsRefund: actual.mandateSupportsRefund,
    mandateRefundableAmount: actual.mandateRefundableAmount,
    mandatePauseUntil: actual.mandatePauseUntil,
  };
});
vi.mock("@/lib/lazy-payflow", () => ({
  payflow: payflowMock,
  server: { getTransaction: vi.fn().mockResolvedValue(null) },
}));
vi.mock("@/lib/chain", () => chainMock);
vi.mock("@/lib/token", () => ({
  metaFor: (metas: Map<string, { symbol: string; decimals: number }>, token?: string | null) =>
    metas.get(token ?? "") ?? { symbol: "XLM", decimals: 7 },
  useTokenMetas: () =>
    new Map([
      [XLM, { symbol: "XLM", decimals: 7 }],
      [USDC, { symbol: "USDC", decimals: 6 }],
    ]),
}));

function plan(id: number, name: string, token: string) {
  return {
    id,
    merchant: MERCHANT,
    name,
    token,
    amount: "10000000",
    period: 2_592_000,
    active: 1,
    ledger: 0,
  };
}

function mandate(overrides: Partial<ApiMandate>): ApiMandate {
  return {
    id: 10,
    subscriber: SUB_A,
    merchant: MERCHANT,
    plan_id: 1,
    amount: "10000000",
    period: 2_592_000,
    next_charge: Math.floor(Date.now() / 1000) + 86_400,
    last_charge: 0,
    charges_made: 0,
    max_charges: 0,
    fee_bps: 100,
    status: "Active",
    token: XLM,
    ...overrides,
  };
}

beforeEach(() => {
  wallet.address = MERCHANT;
  wallet.networkMismatch = false;
  apiMock.isConfigured.mockReturnValue(true);
  apiMock.plans.mockResolvedValue({
    plans: [plan(1, "Starter", XLM), plan(2, "Growth", USDC)],
  });
  apiMock.mandatesFor.mockResolvedValue({
    mandates: [
      mandate({ id: 10, subscriber: SUB_A, plan_id: 1, status: "Active", token: XLM }),
      mandate({ id: 11, subscriber: SUB_B, plan_id: 1, status: "Cancelled", token: XLM }),
      mandate({ id: 12, subscriber: SUB_C, plan_id: 2, status: "Active", token: USDC }),
    ],
  });
  apiMock.unpaidMandates.mockResolvedValue(null);
  apiMock.merchantSummary.mockResolvedValue(null);
  apiMock.merchantRevenue.mockResolvedValue(null);
  apiMock.merchantChurn.mockResolvedValue(null);
  apiMock.merchantCohortRetention.mockResolvedValue(null);
  apiMock.planStats.mockImplementation(async (id: number) =>
    id === 1
      ? { subscriber_count: 1, total_collected: "30000000", cancellations: 1 }
      : { subscriber_count: 1, total_collected: "70000000", cancellations: 0 },
  );
  apiMock.chargeAttempts.mockResolvedValue(null);
  apiMock.webhooks.mockResolvedValue([]);
  chainMock.chainPlanSubscriberCount.mockResolvedValue(null);
  chainMock.chainMerchantSummary.mockReturnValue({
    merchant: MERCHANT,
    activeMandates: 2,
    totalCollected: null,
    chargeCount: 0,
    mrr: "0",
  });
  payflowMock.feeBps.mockResolvedValue(100);
  payflowMock.vaultBalance.mockResolvedValue(10_000_000n);
  payflowMock.getProfile.mockResolvedValue(null);
  payflowMock.getMandate.mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("MerchantPage subscriber filters (#284)", () => {
  it("filters by plan and active/cancelled status, with an empty state and reset", async () => {
    render(<MerchantPage />);
    await screen.findByText("#10");

    const planFilter = screen.getByLabelText("Plan") as HTMLSelectElement;
    const statusFilter = screen.getByLabelText("Status") as HTMLSelectElement;

    fireEvent.change(planFilter, { target: { value: "1" } });
    expect(screen.getByText("#10")).toBeTruthy();
    expect(screen.getByText("#11")).toBeTruthy();
    expect(screen.queryByText("#12")).toBeNull();
    expect(screen.getByText("Showing 2 of 3 subscribers")).toBeTruthy();

    fireEvent.change(statusFilter, { target: { value: "cancelled" } });
    expect(screen.getByText("#11")).toBeTruthy();
    expect(screen.queryByText("#10")).toBeNull();

    fireEvent.change(planFilter, { target: { value: "2" } });
    expect(screen.getByText("No subscribers match these filters")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(screen.getByText("#10")).toBeTruthy();
    expect(screen.getByText("#11")).toBeTruthy();
    expect(screen.getByText("#12")).toBeTruthy();
    expect(planFilter.value).toBe("all");
    expect(statusFilter.value).toBe("all");
  });
});

describe("MerchantPage payout address (#285)", () => {
  it("shows the payout address with copy and explorer link on the dashboard and plan cards", async () => {
    render(<MerchantPage />);
    // The plan name appears both on its card and as a row header in the plan
    // performance table, so wait for any of them rather than a unique one.
    await screen.findAllByText("Starter");

    const panel = screen.getByRole("region", { name: "Payout address" });
    const link = within(panel).getByRole("link", { name: MERCHANT });
    expect(link.getAttribute("href")).toBe(
      `https://stellar.expert/explorer/testnet/account/${MERCHANT}`,
    );
    expect(within(panel).getByRole("button", { name: "Copy address" })).toBeTruthy();
    expect(panel.textContent).toContain("Charges for every plan settle to this account.");

    // Each plan card also names where its charges settle.
    const settleLabels = screen.getAllByText("Charges settle to");
    expect(settleLabels.length).toBeGreaterThanOrEqual(2);
  });
});

describe("MerchantPage revenue by token (#286)", () => {
  it("shows the per-token revenue split from plan stats", async () => {
    render(<MerchantPage />);

    const region = await screen.findByRole("region", { name: "Revenue by token table" });
    const table = within(region);
    await waitFor(() => {
      expect(table.getByLabelText("3 XLM")).toBeTruthy();
      expect(table.getByLabelText("70 USDC")).toBeTruthy();
    });
    expect(table.getAllByText("XLM").length).toBeGreaterThan(0);
    expect(table.getAllByText("USDC").length).toBeGreaterThan(0);
    expect(table.getAllByText("30%").length).toBeGreaterThan(0);
    expect(table.getAllByText("70%").length).toBeGreaterThan(0);
  });
});

describe("MerchantPage at-risk mandates (#287)", () => {
  it("highlights mandates with repeated trailing failed charges", async () => {
    apiMock.chargeAttempts.mockImplementation(async (id: number) =>
      id === 10
        ? [
            {
              id: 1,
              mandate_id: 10,
              attempted_at: 100,
              result: "failed",
              error_code: 5,
              error_message: "Insufficient vault balance",
              tx_hash: null,
            },
            {
              id: 2,
              mandate_id: 10,
              attempted_at: 200,
              result: "failed",
              error_code: 5,
              error_message: "Insufficient vault balance",
              tx_hash: null,
            },
          ]
        : null,
    );

    render(<MerchantPage />);

    expect(await screen.findByText("At risk — 2 failed charges in a row")).toBeTruthy();
    expect(
      screen.getByText("1 mandates have repeated failed charges and need follow-up."),
    ).toBeTruthy();
    expect(
      screen.getByText(/Repeated charge failures — follow up with the subscriber/),
    ).toBeTruthy();
    expect(apiMock.chargeAttempts).toHaveBeenCalledWith(10);
  });
});
