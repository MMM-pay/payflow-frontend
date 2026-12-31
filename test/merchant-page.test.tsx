// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import MerchantPage from "@/app/merchant/page";
import { PLAN_VIEW_STORAGE_KEY } from "@/lib/plan-view";

/**
 * The publish form used to accept any text as a price and only fail when the
 * transaction was simulated, so a merchant paid for a failed attempt. These
 * tests pin the two acceptance criteria: invalid input disables Publish with a
 * message, and the fee preview is bigint math rather than a percentage of a
 * rounded display string.
 */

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
  merchantSummary: vi.fn(),
  merchantRevenue: vi.fn(),
  merchantChurn: vi.fn(),
  merchantCohortRetention: vi.fn(),
  planStats: vi.fn(),
  stream: vi.fn(),
  webhooks: vi.fn(),
  addWebhook: vi.fn(),
  deleteWebhook: vi.fn(),
  testWebhook: vi.fn(),
}));

const payflowMock = vi.hoisted(() => ({
  feeBps: vi.fn(),
  createPlan: vi.fn(),
  schedulePlan: vi.fn(),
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

const endMandatesMock = vi.hoisted(() => vi.fn());

const chainMock = vi.hoisted(() => ({
  MERCHANT_MANDATE_PAGE_SIZE: 50,
  chainMandatesFor: vi.fn(),
  chainMerchantMandatesPage: vi.fn(async () => ({ rows: [], total: 0 })),
  chainMerchantSummary: vi.fn(),
  chainPlansOf: vi.fn(),
  chainPlanSubscriberCount: vi.fn(),
  endable: vi.fn(() => false),
  mandateFunding: vi.fn(() => ({ status: "funded", shortfall: 0n })),
}));

vi.mock("@/lib/wallet", () => ({ useWallet: () => wallet }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { api: apiMock, checkWebhookUrl: actual.checkWebhookUrl };
});
vi.mock("@/lib/payflow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/payflow")>();
  return { payflow: payflowMock, MAX_NAME_LEN: 64, MAX_PAGE: actual.MAX_PAGE, nameByteLength: (n: string) => n.length, mandateSupportsRefund: actual.mandateSupportsRefund, mandateRefundableAmount: actual.mandateRefundableAmount, mandatePauseUntil: actual.mandatePauseUntil };
});
vi.mock("@/lib/lazy-payflow", () => ({
  payflow: payflowMock,
  server: { getTransaction: vi.fn().mockResolvedValue(null) },
}));
vi.mock("@/lib/end-mandates", () => ({ endMandates: endMandatesMock }));
vi.mock("@/lib/chain", () => chainMock);
vi.mock("@/components/RevenueChart", async (importOriginal) => {
  // next/dynamic with ssr:false does not render in the Vitest jsdom environment.
  // Export a synchronous stand-in that mirrors the aria-label semantics used by
  // the real chart so the test can assert on the computed totals.
  const { fromStroops } = await import("@/lib/format");
  type TokenMeta = { symbol: string; decimals: number };
  type RevenuePoint = { start: number; gross: bigint; fee: bigint; net: bigint };
  return {
    RevenueChart: ({ points, meta }: { points: RevenuePoint[]; meta: TokenMeta }) => {
      const total = points.reduce((s, p) => s + p.net, 0n);
      const peak = points.reduce((m, p) => (p.net > m ? p.net : m), 0n);
      const fmt = (v: bigint) => `${fromStroops(v, 4, meta.decimals)} ${meta.symbol}`;
      return <svg role="img" aria-label={`total ${fmt(total)}, peak ${fmt(peak)}`} />;
    },
  };
});

const MERCHANT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";

beforeEach(() => {
  wallet.address = MERCHANT;
  wallet.networkMismatch = false;
  apiMock.isConfigured.mockReturnValue(true);
  apiMock.plans.mockResolvedValue({ plans: [] });
  apiMock.mandatesFor.mockResolvedValue({ mandates: [] });
  apiMock.merchantSummary.mockResolvedValue(null);
  apiMock.merchantRevenue.mockResolvedValue(null);
  apiMock.merchantChurn.mockResolvedValue(null);
  apiMock.merchantCohortRetention.mockResolvedValue(null);
  apiMock.planStats.mockResolvedValue(null);
  apiMock.webhooks.mockResolvedValue([]);
  chainMock.chainPlanSubscriberCount.mockResolvedValue(null);
  chainMock.mandateFunding.mockReturnValue({ status: "funded", shortfall: 0n });
  payflowMock.feeBps.mockResolvedValue(100); // 1%
  payflowMock.createPlan.mockResolvedValue("tx-hash");
  payflowMock.schedulePlan.mockResolvedValue("tx-hash");
  payflowMock.vaultBalance.mockResolvedValue(10_000_000n);
  payflowMock.getProfile.mockResolvedValue(null);
  payflowMock.getMandate.mockResolvedValue({
    id: 1,
    subscriber: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    merchant: MERCHANT,
    plan_id: 1,
    token: "",
    amount: 10_000_000n,
    period: 2_592_000n,
    next_charge: 0n,
    last_charge: 0n,
    charges_made: 0,
    max_charges: 0,
    fee_bps: 100,
    status: ["Active"],
    discount_bps: 0,
    discount_charges: 0,
  });
  endMandatesMock.mockReset();
  endMandatesMock.mockResolvedValue({ ended: [], failed: null });
  chainMock.chainMerchantSummary.mockReturnValue({
    merchant: MERCHANT,
    activeMandates: 0,
    totalCollected: null,
    chargeCount: 0,
    mrr: "0",
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

const PLAN_TOKEN_XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const PLAN_TOKEN_USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

describe("MerchantPage revenue chart renders correct totals (#541)", () => {
  it("displays the net total and peak matching the seeded charge events", async () => {
    // Seed a known set of charge events: 1 XLM, 4 XLM, 2 XLM, 3 XLM = 10 XLM total, peak 4 XLM.
    const DAY = 86_400;
    const START = Math.floor(new Date("2026-10-01T00:00:00Z").getTime() / 1000);
    function stroop(xlm: number) {
      return String(Math.round(xlm * 1e7));
    }
    apiMock.merchantRevenue.mockResolvedValue({
      buckets: [
        { start: START + 0 * DAY, gross: stroop(1), fee: "0", net: stroop(1) },
        { start: START + 1 * DAY, gross: stroop(4), fee: "0", net: stroop(4) },
        { start: START + 2 * DAY, gross: stroop(2), fee: "0", net: stroop(2) },
        { start: START + 3 * DAY, gross: stroop(3), fee: "0", net: stroop(3) },
      ],
    });

    render(<MerchantPage />);

    // The chart's accessible label must reflect the correct total and peak.
    const img = await screen.findByRole("img");
    const label = img.getAttribute("aria-label") ?? "";
    expect(label).toContain("total 10 XLM");
    expect(label).toContain("peak 4 XLM");
  });
});
/** The plans panel, scoped so plan cards are not confused with the performance table rows. */
function planList(): HTMLElement {
  const panel = screen
    .getByRole("heading", { name: "My plans" })
    .closest("section");
  if (!panel) throw new Error("plans panel not found");
  return panel;
}

describe("MerchantPage monthly subscriber activity table accessibility", () => {
  it("names the table and scopes its column and row headers", async () => {
    apiMock.merchantChurn.mockResolvedValue({
      merchant: MERCHANT,
      bucket: "month",
      totals: { started: 1, cancelled: 0, ended: 0, completed: 0, net: 1 },
      buckets: [
        { bucket: "2026-01", started: 1, cancelled: 0, ended: 0, completed: 0, net: 1 },
      ],
    });

    render(<MerchantPage />);

    const table = await screen.findByRole("table", { name: /Monthly subscription starts/ });
    const columnHeaders = within(table).getAllByRole("columnheader");
    expect(columnHeaders.map((header) => header.textContent)).toEqual([
      "Month (UTC)",
      "Started",
      "Subscriber cancellations",
      "Merchant-ended",
      "Completed",
      "Net subscriber change",
    ]);
    expect(columnHeaders.every((header) => header.getAttribute("scope") === "col")).toBe(true);
    const rowHeaders = within(table).getAllByRole("rowheader");
    expect(rowHeaders.map((header) => header.textContent)).toEqual(["2026-01"]);
    expect(rowHeaders.every((header) => header.getAttribute("scope") === "row")).toBe(true);
  });
});

describe("MerchantPage amount rendering", () => {
  it("preserves a zero collected total", async () => {
    chainMock.chainMerchantSummary.mockReturnValue({
      merchant: MERCHANT,
      activeMandates: 0,
      totalCollected: 0n,
      chargeCount: 0,
      mrr: "0",
    });

    render(<MerchantPage />);

    const collected = screen.getByText("Collected").closest(".panel");
    await waitFor(() => {
      expect(
        collected?.querySelector('[data-testid="money-amount"]')?.getAttribute("aria-label"),
      ).toBe("0 XLM");
    });
  });
});

describe("MerchantPage revenue chart renders correct totals (#541)", () => {
  it("displays the net total and peak matching the seeded charge events", async () => {
    // Seed a known set of charge events: 1 XLM, 4 XLM, 2 XLM, 3 XLM = 10 XLM total, peak 4 XLM.
    const DAY = 86_400;
    const START = Math.floor(new Date("2026-10-01T00:00:00Z").getTime() / 1000);
    function stroop(xlm: number) {
      return String(Math.round(xlm * 1e7));
    }
    apiMock.merchantRevenue.mockResolvedValue({
      buckets: [
        { start: START + 0 * DAY, gross: stroop(1), fee: "0", net: stroop(1) },
        { start: START + 1 * DAY, gross: stroop(4), fee: "0", net: stroop(4) },
        { start: START + 2 * DAY, gross: stroop(2), fee: "0", net: stroop(2) },
        { start: START + 3 * DAY, gross: stroop(3), fee: "0", net: stroop(3) },
      ],
    });

    render(<MerchantPage />);

    // The chart's accessible label must reflect the correct total and peak.
    const img = await screen.findByRole("img");
    const label = img.getAttribute("aria-label") ?? "";
    expect(label).toContain("total 10 XLM");
    expect(label).toContain("peak 4 XLM");
  });
});

describe("MerchantPage plan search and filters (#300)", () => {
  beforeEach(() => {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 1, merchant: MERCHANT, name: "Starter", token: PLAN_TOKEN_XLM, amount: "10000000", period: 2_592_000, active: 1, ledger: 0 },
        { id: 2, merchant: MERCHANT, name: "Growth", token: PLAN_TOKEN_USDC, amount: "20000000", period: 2_592_000, active: 1, ledger: 0 },
        { id: 3, merchant: MERCHANT, name: "Legacy", token: PLAN_TOKEN_USDC, amount: "30000000", period: 2_592_000, active: 0, ledger: 0 },
      ],
    });
  });

  it("filters the plan listing by name", async () => {
    render(<MerchantPage />);
    await within(planList()).findByText("Starter");

    fireEvent.change(screen.getByLabelText("Search plans by name"), {
      target: { value: "grow" },
    });

    expect(within(planList()).getByText("Growth")).toBeTruthy();
    expect(within(planList()).queryByText("Starter")).toBeNull();
    expect(within(planList()).queryByText("Legacy")).toBeNull();
  });

  it("filters the archive tab by token", async () => {
    render(<MerchantPage />);
    await within(planList()).findByText("Starter");

    // Deactivated plans are kept out of the active listing entirely.
    expect(within(planList()).queryByText("Legacy")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /Archive/ }));
    expect(within(planList()).getByText("Legacy")).toBeTruthy();
    expect(within(planList()).queryByText("Starter")).toBeNull();

    fireEvent.change(screen.getByLabelText("Token:"), {
      target: { value: PLAN_TOKEN_XLM },
    });
    expect(await screen.findByText("No plans match these filters")).toBeTruthy();
  });

  it("resets the filters from the empty state", async () => {
    render(<MerchantPage />);
    await within(planList()).findByText("Starter");

    fireEvent.change(screen.getByLabelText("Search plans by name"), {
      target: { value: "nothing matches this" },
    });
    expect(await screen.findByText("No plans match these filters")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));

    expect(await within(planList()).findByText("Starter")).toBeTruthy();
    expect(
      (screen.getByLabelText("Search plans by name") as HTMLInputElement).value,
    ).toBe("");
  });
});

describe("MerchantPage plan embed", () => {
  it("shows a copyable, correctly based snippet for the selected plan", async () => {
    apiMock.plans.mockResolvedValue({
      plans: [
        {
          id: 12,
          merchant: MERCHANT,
          name: "Starter",
          token: PLAN_TOKEN_XLM,
          amount: "10000000",
          period: 2_592_000,
          active: 1,
          ledger: 0,
        },
      ],
    });

    render(<MerchantPage />);
    await within(planList()).findByText("Starter");
    fireEvent.click(screen.getByRole("button", { name: "Embed snippet for plan Starter" }));

    const panel = await screen.findByRole("region", { name: "Embed on your website" });
    await waitFor(() => {
      expect(panel.textContent).toContain(
        "http://localhost:3000/embed/payflow-embed.js",
      );
    });
    expect(panel.textContent).toContain(`plan-id="12"`);
    expect(panel.textContent).toContain(`merchant="${MERCHANT}"`);
    expect(
      within(panel).getByRole("button", { name: "Copy embed snippet" }),
    ).toBeTruthy();
  });
});

describe("MerchantPage plan archive (#373)", () => {
  beforeEach(() => {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 1, merchant: MERCHANT, name: "Starter", token: PLAN_TOKEN_XLM, amount: "10000000", period: 2_592_000, active: 1, ledger: 0 },
        { id: 2, merchant: MERCHANT, name: "Growth", token: PLAN_TOKEN_USDC, amount: "20000000", period: 2_592_000, active: 1, ledger: 0 },
        { id: 3, merchant: MERCHANT, name: "Legacy", token: PLAN_TOKEN_USDC, amount: "30000000", period: 2_592_000, active: 0, ledger: 0 },
      ],
    });
  });

  it("separates deactivated plans into an archive tab with counts", async () => {
    render(<MerchantPage />);
    await within(planList()).findByText("Starter");

    expect(screen.getByRole("tab", { name: /Active/ }).textContent).toContain("2");
    expect(screen.getByRole("tab", { name: /Archive/ }).textContent).toContain("1");
    expect(screen.getByRole("tab", { name: /Active/ }).getAttribute("aria-selected")).toBe("true");

    fireEvent.click(screen.getByRole("tab", { name: /Archive/ }));
    expect(screen.getByRole("tab", { name: /Archive/ }).getAttribute("aria-selected")).toBe("true");
    expect(within(planList()).getByText("Legacy")).toBeTruthy();
    expect(within(planList()).queryByText("Starter")).toBeNull();
    expect(within(planList()).queryByText("Growth")).toBeNull();
  });

  it("keeps the search filter while switching tabs", async () => {
    render(<MerchantPage />);
    await within(planList()).findByText("Starter");

    fireEvent.change(screen.getByLabelText("Search plans by name"), {
      target: { value: "legacy" },
    });
    expect(await screen.findByText("No plans match these filters")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Archive/ }));
    expect(within(planList()).getByText("Legacy")).toBeTruthy();
  });

  it("says the archive is empty instead of claiming there are no plans", async () => {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 1, merchant: MERCHANT, name: "Starter", token: PLAN_TOKEN_XLM, amount: "10000000", period: 2_592_000, active: 1, ledger: 0 },
      ],
    });
    render(<MerchantPage />);
    await within(planList()).findByText("Starter");

    fireEvent.click(screen.getByRole("tab", { name: /Archive/ }));
    expect(screen.getByText("No archived plans")).toBeTruthy();
  });

  it("shows the count of deactivated plans hidden in the active view (#197)", async () => {
    render(<MerchantPage />);
    // Scoped like the rest of this describe: the plan performance table names
    // the same plans, so an unscoped match finds two elements.
    await within(planList()).findByText("Starter");

    expect(screen.getByText("1 deactivated plan hidden")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Archive/ }));
    expect(screen.queryByText("1 deactivated plan hidden")).toBeNull();
  });

  it("remembers the chosen plan view locally (#197)", async () => {
    window.localStorage.setItem(PLAN_VIEW_STORAGE_KEY, "archive");
    render(<MerchantPage />);

    await within(planList()).findByText("Legacy");
    expect(screen.getByRole("tab", { name: /Archive/ }).getAttribute("aria-selected")).toBe("true");
    expect(within(planList()).queryByText("Starter")).toBeNull();
  });

  it("stores the changed plan view locally (#197)", async () => {
    render(<MerchantPage />);
    await within(planList()).findByText("Starter");

    fireEvent.click(screen.getByRole("tab", { name: /Archive/ }));
    expect(window.localStorage.getItem(PLAN_VIEW_STORAGE_KEY)).toBe("archive");
    fireEvent.click(screen.getByRole("tab", { name: /Active/ }));
    expect(window.localStorage.getItem(PLAN_VIEW_STORAGE_KEY)).toBe("active");
  });
});

/** Type into the price field and return the Publish button. */
async function fillPrice(value: string): Promise<HTMLButtonElement> {
  const field = (await screen.findByLabelText(/price/i)) as HTMLInputElement;
  fireEvent.change(field, { target: { value } });
  return screen.getByRole("button", { name: /publish plan/i }) as HTMLButtonElement;
}

/** Switch the billing-period picker to Custom and set the count (and unit). */
async function chooseCustom(count: string, unit = "day"): Promise<void> {
  fireEvent.change(await screen.findByLabelText(/billing period/i), {
    target: { value: "custom" },
  });
  fireEvent.change(screen.getByLabelText(/custom period/i), { target: { value: count } });
  if (unit !== "day") {
    fireEvent.change(screen.getByLabelText(/^unit$/i), { target: { value: unit } });
  }
}

describe("MerchantPage bulk subscriber export (#374)", () => {
  const SUB_A = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
  const SUB_B = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBWHF";

  beforeEach(() => {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 1, merchant: MERCHANT, name: "Starter", token: PLAN_TOKEN_XLM, amount: "10000000", period: 2_592_000, active: 1, ledger: 0 },
        { id: 2, merchant: MERCHANT, name: "Growth", token: PLAN_TOKEN_USDC, amount: "20000000", period: 2_592_000, active: 1, ledger: 0 },
      ],
    });
    apiMock.mandatesFor.mockResolvedValue({
      mandates: [
        { id: 10, subscriber: SUB_A, merchant: MERCHANT, plan_id: 1, amount: "10000000", period: 2_592_000, next_charge: Math.floor(Date.now() / 1000) + 86_400, last_charge: 0, charges_made: 2, max_charges: 12, fee_bps: 100, status: "Active", token: PLAN_TOKEN_XLM },
        { id: 11, subscriber: SUB_B, merchant: MERCHANT, plan_id: 2, amount: "20000000", period: 2_592_000, next_charge: Math.floor(Date.now() / 1000) + 86_400, last_charge: 0, charges_made: 0, max_charges: 0, fee_bps: 100, status: "Active", token: PLAN_TOKEN_USDC },
      ],
    });
  });

  it("selects multiple subscribers and downloads one CSV together", async () => {
    let downloaded: Blob | null = null;
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn((blob: Blob) => {
        downloaded = blob;
        return "blob:subscribers";
      }),
    });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });

    render(<MerchantPage />);
    const exportButton = await screen.findByRole("button", { name: "Export selected (0)" });
    expect((exportButton as HTMLButtonElement).disabled).toBe(true);

    const first = screen.getByLabelText("Select subscription #10 for export");
    const second = screen.getByLabelText("Select subscription #11 for export");
    fireEvent.click(first);
    fireEvent.click(second);

    expect(screen.getByText("2 selected for export")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Export selected (2)" }));

    await waitFor(() => expect(downloaded).not.toBeNull());
    const text = await downloaded!.text();
    const lines = text.split("\n");
    expect(lines[0]).toBe(
      "mandate id,subscriber,plan id,plan name,status,amount,token,period seconds,charges made,max charges,next charge",
    );
    expect(lines).toHaveLength(3);
    expect(text).toContain(`${SUB_A},1,Starter,Active,1,XLM,2592000,2,12`);
    expect(text).toContain(`${SUB_B},2,Growth,Active,2,XLM,2592000,0,0`);
    // The selection is cleared once the file is built.
    expect(await screen.findByText("0 selected for export")).toBeTruthy();
  });

  it("select all includes every subscriber and can clear the selection", async () => {
    render(<MerchantPage />);
    await screen.findByRole("button", { name: "Export selected (0)" });

    fireEvent.click(screen.getByLabelText("Select all subscribers for export"));
    expect(screen.getByText("2 selected for export")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Select all subscribers for export"));
    expect(screen.getByText("0 selected for export")).toBeTruthy();
  });
});

describe("MerchantPage publish form", () => {
  it("keeps Publish disabled and explains why while the price is unusable", async () => {
    render(<MerchantPage />);

    // An untouched empty field is not an error yet, but Publish stays off.
    const empty = await fillPrice("");
    expect(empty.disabled).toBe(true);
    expect(screen.queryByText("Enter an amount.")).toBeNull();

    // Letters are stripped at the keyboard now, so the garbage that reaches
    // the parser is a malformed number like 1.2.3 (issue #46's filter).
    fireEvent.change(screen.getByLabelText(/price/i), { target: { value: "1.2.3" } });
    expect(
      (screen.getByRole("button", { name: /publish plan/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText(/Enter a positive number/i)).toBeTruthy();
  });

  it("explains the empty field once the merchant has blurred it", async () => {
    render(<MerchantPage />);
    const field = (await screen.findByLabelText(/price/i)) as HTMLInputElement;
    fireEvent.blur(field);

    expect(screen.getByText("Enter an amount.")).toBeTruthy();
  });

  it("rejects more decimal places than the token can represent", async () => {
    render(<MerchantPage />);

    const publish = await fillPrice("1.00000001");
    expect(publish.disabled).toBe(true);
    expect(screen.getByText(/At most 7 decimal places\./i)).toBeTruthy();
  });

  it("accepts the separators the merchant's locale uses", async () => {
    // Issue #46: a comma-decimal keyboard produces "1,5" or "1.234,5";
    // both must publish the same bigint as their dot-decimal twins.
    render(<MerchantPage />);

    const publish = await fillPrice("1.234,5");
    expect(publish.disabled).toBe(false);

    fireEvent.click(publish);
    await waitFor(() => expect(payflowMock.createPlan).toHaveBeenCalled());
    expect(payflowMock.createPlan.mock.calls[0]?.[2]).toMatchObject({
      amount: 12_345_000_000n,
    });
  });

  it("rejects a price of zero, which the contract would reject too", async () => {
    render(<MerchantPage />);

    const publish = await fillPrice("0");
    expect(publish.disabled).toBe(true);
    expect(screen.getByText("Amount must be greater than zero.")).toBeTruthy();
    expect(payflowMock.createPlan).not.toHaveBeenCalled();
  });

  it("marks the field invalid and points it at the message for screen readers", async () => {
    render(<MerchantPage />);
    await fillPrice("1.2.3");

    const field = screen.getByLabelText(/price/i);
    expect(field.getAttribute("aria-invalid")).toBe("true");
    const describedBy = field.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)?.textContent).toMatch(
      /Enter a positive number/i,
    );
  });

  it("previews the fee split in bigint, not a percentage of a rounded display", async () => {
    render(<MerchantPage />);
    // 0.1 XLM at 1% is a fee of exactly 0.001 XLM. Rounding to 4dp for display
    // before taking the percentage would give 0.00099, and the merchant would
    // never see a charge they could reconcile.
    await fillPrice("0.1");

    await waitFor(() =>
      expect(screen.getByText(/you receive/)).toBeTruthy(),
    );
    const preview = document.getElementById("price-preview")?.textContent ?? "";
    expect(preview).toContain("Subscriber pays 0.1 XLM");
    expect(preview).toContain("protocol fee 0.001 XLM (1%)");
    expect(preview).toContain("you receive 0.099 XLM");
  });

  it("publishes the parsed amount rather than re-reading the field", async () => {
    render(<MerchantPage />);
    // "1." passes validation as an unfinished entry; re-parsing it would throw
    // after the merchant had already approved the transaction in their wallet.
    await fillPrice("1.");
    payflowMock.createPlan.mockClear();

    fireEvent.click(screen.getByRole("button", { name: /publish plan/i }));

    await waitFor(() => expect(payflowMock.createPlan).toHaveBeenCalled());
    expect(payflowMock.createPlan.mock.calls[0]?.[2]).toMatchObject({ amount: 10_000_000n });
  });

  it("still previews a 0% split when the contract fee cannot be read", async () => {
    payflowMock.feeBps.mockRejectedValue(new Error("RPC down"));
    render(<MerchantPage />);

    await fillPrice("5");

    await waitFor(() => expect(screen.getByText(/you receive/)).toBeTruthy());
    expect(document.getElementById("price-preview")?.textContent).toContain("you receive 5 XLM");
    // The form is still usable: an unreadable fee must not block publishing.
    expect(screen.getByRole("button", { name: /publish plan/i }).hasAttribute("disabled")).toBe(
      false,
    );
  });
});

/**
 * Issue #29: five fixed periods meant a merchant billing fortnightly or
 * quarterly could not use Payflow. The picker keeps those five and adds
 * Custom; these tests pin the conversion to whole seconds and the acceptance
 * criterion — a below-minimum period is rejected in the form, with the
 * contract's wording, so the wallet never opens for a doomed publish.
 */
describe("MerchantPage period picker", () => {
  it("offers the original five presets plus Custom, opening on monthly", async () => {
    render(<MerchantPage />);

    const select = (await screen.findByLabelText(/billing period/i)) as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "Every minute (demo)",
      "Daily",
      "Weekly",
      "Monthly",
      "Yearly",
      "Custom…",
    ]);
    expect(select.value).toBe("2592000");
    // Nothing custom is on screen until it is asked for.
    expect(screen.queryByLabelText(/custom period/i)).toBeNull();
  });

  it("publishes a fortnightly period once Custom is chosen", async () => {
    render(<MerchantPage />);

    const publish = await fillPrice("1");
    await chooseCustom("2", "week");

    expect(publish.disabled).toBe(false);
    fireEvent.click(publish);

    await waitFor(() => expect(payflowMock.createPlan).toHaveBeenCalled());
    expect(payflowMock.createPlan.mock.calls[0]?.[2]).toMatchObject({ period: 1_209_600 });
  });

  it("publishes a quarterly period counted in months", async () => {
    render(<MerchantPage />);

    const publish = await fillPrice("1");
    await chooseCustom("3", "month");

    expect(publish.disabled).toBe(false);
    fireEvent.click(publish);

    await waitFor(() => expect(payflowMock.createPlan).toHaveBeenCalled());
    expect(payflowMock.createPlan.mock.calls[0]?.[2]).toMatchObject({ period: 7_776_000 });
  });

  it("still publishes the monthly default when Custom is never chosen", async () => {
    render(<MerchantPage />);

    const publish = await fillPrice("1");
    fireEvent.click(publish);

    await waitFor(() => expect(payflowMock.createPlan).toHaveBeenCalled());
    expect(payflowMock.createPlan.mock.calls[0]?.[2]).toMatchObject({ period: 2_592_000 });
  });

  it("rejects a below-minimum custom period with the contract's own words", async () => {
    render(<MerchantPage />);

    const publish = await fillPrice("1");
    await chooseCustom("0");

    expect(publish.disabled).toBe(true);
    expect(screen.getByText("Billing period must be at least 60 seconds.")).toBeTruthy();
    // Disabled buttons swallow clicks, so this stays an unsubmitted form even
    // if something re-dispatches one.
    fireEvent.click(publish);
    expect(payflowMock.createPlan).not.toHaveBeenCalled();
  });

  it("keeps Publish off for an empty custom count and says what is missing", async () => {
    render(<MerchantPage />);

    const publish = await fillPrice("1");
    await chooseCustom("");

    // Choosing Custom is itself the request for a period, so the form names
    // the gap at once rather than waiting to be told — but nothing below the
    // 60-second floor (an uncomputed period included) can be published.
    expect(publish.disabled).toBe(true);
    expect(screen.getByText("Enter a whole number of days.")).toBeTruthy();
  });

  it("points a bad custom count at its message for screen readers", async () => {
    render(<MerchantPage />);
    await fillPrice("1");
    await chooseCustom("0");

    const field = screen.getByLabelText(/custom period/i);
    expect(field.getAttribute("aria-invalid")).toBe("true");
    const describedBy = field.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)?.textContent).toBe(
      "Billing period must be at least 60 seconds.",
    );
  });

  it("rejects a fractional count and names the unit in the message", async () => {
    render(<MerchantPage />);

    const publish = await fillPrice("1");
    await chooseCustom("2.5");

    expect(publish.disabled).toBe(true);
    expect(screen.getByText("Enter a whole number of days.")).toBeTruthy();

    // Changing the unit re-labels the complaint: the count is still unusable,
    // and the message still names the unit now selected.
    fireEvent.change(screen.getByLabelText(/^unit$/i), { target: { value: "week" } });
    expect(screen.getByText("Enter a whole number of weeks.")).toBeTruthy();
  });

  it("lets the merchant change their mind back to a preset", async () => {
    render(<MerchantPage />);

    const publish = await fillPrice("1");
    await chooseCustom("0");
    expect(publish.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/billing period/i), { target: { value: "604800" } });
    expect(screen.queryByLabelText(/custom period/i)).toBeNull();
    expect(publish.disabled).toBe(false);

    fireEvent.click(publish);
    await waitFor(() => expect(payflowMock.createPlan).toHaveBeenCalled());
    expect(payflowMock.createPlan.mock.calls[0]?.[2]).toMatchObject({ period: 604_800 });
  });
});

/**
 * Deactivate all plans (issue #172).
 *
 * The plan registry can deactivate a page of a merchant's plans in one call
 * (deactivate_page). The UI confirms the action with the number of active
 * plans and open mandates affected, then pages through with deactivate_page.
 * Progress is shown for merchants with more than one page.
 */
describe("MerchantPage deactivate all plans", () => {
  /** Shared setup for tests that need active plans and mandates. */
  function setupActivePlans() {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 1, merchant: MERCHANT, name: "Plan 1", token: "", amount: "10000000", period: 2_592_000, active: 1, ledger: 0 },
        { id: 2, merchant: MERCHANT, name: "Plan 2", token: "", amount: "20000000", period: 2_592_000, active: 1, ledger: 0 },
        { id: 3, merchant: MERCHANT, name: "Plan 3", token: "", amount: "30000000", period: 2_592_000, active: 0, ledger: 0 },
      ],
    });
    apiMock.mandatesFor.mockResolvedValue({
      mandates: [
        { id: 10, subscriber: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", merchant: MERCHANT, plan_id: 1, amount: "10000000", period: 2_592_000, next_charge: Math.floor(Date.now() / 1000) + 86_400, last_charge: 0, charges_made: 0, max_charges: 0, fee_bps: 100, status: "Active", token: "" },
        { id: 11, subscriber: "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBWHF", merchant: MERCHANT, plan_id: 2, amount: "20000000", period: 2_592_000, next_charge: Math.floor(Date.now() / 1000) + 86_400, last_charge: 0, charges_made: 0, max_charges: 0, fee_bps: 100, status: "Active", token: "" },
      ],
    });
    chainMock.chainPlanSubscriberCount.mockResolvedValue(null);
    chainMock.chainMerchantSummary.mockReturnValue({
      merchant: MERCHANT,
      activeMandates: 2,
      totalCollected: null,
      chargeCount: 0,
      mrr: "0",
    });
    payflowMock.feeBps.mockResolvedValue(100);
    payflowMock.merchantPlanCount.mockResolvedValue(3);
    payflowMock.deactivatePage.mockResolvedValue("tx-hash");
  }

  /** Wait for the plans list to render (not just the panel header). */
  async function waitForPlans() {
    await within(planList()).findByText("Plan 1");
    await within(planList()).findByText("Plan 2");
  }

  /** A promise the test settles explicitly, to assert in-flight UI. */
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  it("shows the deactivate all button when there are active plans", async () => {
    setupActivePlans();
    render(<MerchantPage />);

    await waitForPlans();
    expect(await screen.findByRole("button", { name: "Deactivate all plans" })).toBeTruthy();
  });

  it("opens a confirmation dialog with active plan count and open mandates", async () => {
    setupActivePlans();
    render(<MerchantPage />);

    await waitForPlans();
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate all plans" }));

    const dialog = await screen.findByRole("dialog", { name: "Deactivate all active plans?" });
    expect(dialog.textContent).toContain("This will deactivate 2 active plans");
    // The impact count arrives with the mandate page, one read after the
    // plans; wait for it rather than racing the dialog's first paint.
    await waitFor(() =>
      expect(dialog.textContent).toContain("Affected open subscriptions: 2 mandates"),
    );
  });

  it("calls deactivate_page for each page and shows progress", async () => {
    setupActivePlans();
    const page = deferred<string>();
    payflowMock.deactivatePage.mockReturnValueOnce(page.promise);

    render(<MerchantPage />);

    await waitForPlans();
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate all plans" }));

    await screen.findByRole("dialog", { name: "Deactivate all active plans?" });
    fireEvent.click(screen.getByRole("button", { name: "Confirm deactivation" }));

    // The call is in flight: the dialog shows the first page in progress.
    await waitFor(() =>
      expect(payflowMock.deactivatePage).toHaveBeenCalledWith(MERCHANT, wallet.signXdr, 0, 3),
    );
    expect(screen.getByRole("button", { name: /Deactivating… \(0\/1 pages\)/ })).toBeTruthy();

    page.resolve("tx-hash");
    await waitFor(() => expect(screen.getByText("All active plans deactivated.")).toBeTruthy());
    expect(payflowMock.deactivatePage).toHaveBeenCalledTimes(1);
  });

  it("pages through multiple pages when plan count exceeds MAX_PAGE", async () => {
    // 60 plans = 2 pages (MAX_PAGE=50)
    setupActivePlans();
    // Override with 60 active plans
    apiMock.plans.mockResolvedValue({
      plans: Array.from({ length: 60 }, (_, i) => ({
        id: i + 1,
        merchant: MERCHANT,
        name: `Plan ${i + 1}`,
        token: "",
        amount: "10000000",
        period: 2_592_000,
        active: 1,
        ledger: 0,
      })),
    });
    apiMock.mandatesFor.mockResolvedValue({ mandates: [] });
    chainMock.chainMerchantSummary.mockReturnValue({
      merchant: MERCHANT,
      activeMandates: 0,
      totalCollected: null,
      chargeCount: 0,
      mrr: "0",
    });
    payflowMock.merchantPlanCount.mockResolvedValue(60);
    const first = deferred<string>();
    const second = deferred<string>();
    payflowMock.deactivatePage.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    render(<MerchantPage />);

    await screen.findByRole("button", { name: "Deactivate all plans" });
    fireEvent.click(screen.getByRole("button", { name: "Deactivate all plans" }));

    await screen.findByRole("dialog", { name: "Deactivate all active plans?" });
    fireEvent.click(screen.getByRole("button", { name: "Confirm deactivation" }));

    // First page, 50 plans, still in flight.
    await waitFor(() =>
      expect(payflowMock.deactivatePage).toHaveBeenCalledWith(MERCHANT, wallet.signXdr, 0, 50),
    );
    expect(screen.getByRole("button", { name: /Deactivating… \(0\/2 pages\)/ })).toBeTruthy();

    // Second page, the remaining 10 plans.
    first.resolve("tx-hash");
    await waitFor(() =>
      expect(payflowMock.deactivatePage).toHaveBeenCalledWith(MERCHANT, wallet.signXdr, 50, 10),
    );
    expect(screen.getByRole("button", { name: /Deactivating… \(1\/2 pages\)/ })).toBeTruthy();

    // Completion.
    second.resolve("tx-hash");
    await waitFor(() => expect(screen.getByText("All active plans deactivated.")).toBeTruthy());
    expect(payflowMock.deactivatePage).toHaveBeenCalledTimes(2);
    // Sixty plan cards plus the mandate page is a heavy render; under the full
    // suite it can exceed the default 5s budget even though it is deterministic.
  }, 20_000);

  it("hides the button when there are no active plans", async () => {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 1, merchant: MERCHANT, name: "Plan 1", token: "", amount: "10000000", period: 2_592_000, active: 0, ledger: 0 },
        { id: 2, merchant: MERCHANT, name: "Plan 2", token: "", amount: "20000000", period: 2_592_000, active: 0, ledger: 0 },
      ],
    });
    apiMock.mandatesFor.mockResolvedValue({ mandates: [] });
    chainMock.chainPlanSubscriberCount.mockResolvedValue(null);
    chainMock.chainMerchantSummary.mockReturnValue({
      merchant: MERCHANT,
      activeMandates: 0,
      totalCollected: null,
      chargeCount: 0,
      mrr: "0",
    });
    payflowMock.feeBps.mockResolvedValue(100);

    render(<MerchantPage />);

    // With no active plans the listing opens on an explanatory empty state;
    // the deactivated plans are still available in the archive tab.
    expect(await screen.findByText("No active plans")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Archive/ }));
    expect(await within(planList()).findByText("Plan 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Deactivate all plans" })).toBeNull();
  });

  it("hides the button when network mismatch", async () => {
    setupActivePlans();
    wallet.networkMismatch = true;
    render(<MerchantPage />);

    await waitForPlans();
    // Button should not render at all when network mismatch
    expect(screen.queryByRole("button", { name: "Deactivate all plans" })).toBeNull();
  });

  it("hides the button while busy (after confirmation)", async () => {
    setupActivePlans();
    const page = deferred<string>();
    payflowMock.deactivatePage.mockReturnValueOnce(page.promise);
    render(<MerchantPage />);

    await waitForPlans();
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate all plans" }));

    await screen.findByRole("dialog", { name: "Deactivate all active plans?" });
    fireEvent.click(screen.getByRole("button", { name: "Confirm deactivation" }));

    // While a run is in flight the panel button cannot re-open the dialog.
    await waitFor(() => expect(payflowMock.deactivatePage).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Deactivate all plans" })).toBeNull();
    const confirmButton = screen.getByRole("button", { name: /Deactivating…/ }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);

    page.resolve("tx-hash");
    await waitFor(() => expect(screen.getByText("All active plans deactivated.")).toBeTruthy());
  });

  it("shows error when deactivate_page fails", async () => {
    setupActivePlans();
    payflowMock.deactivatePage.mockRejectedValue(new Error("RPC error"));

    render(<MerchantPage />);

    await waitForPlans();
    fireEvent.click(await screen.findByRole("button", { name: "Deactivate all plans" }));

    await screen.findByRole("dialog", { name: "Deactivate all active plans?" });
    fireEvent.click(screen.getByRole("button", { name: "Confirm deactivation" }));

    await waitFor(() => expect(screen.getByText("RPC error")).toBeTruthy());
    expect(screen.queryByText("All active plans deactivated.")).toBeNull();
  });

  it("opens a per-plan deactivation dialog with the open-subscription impact text", async () => {
    setupActivePlans();
    render(<MerchantPage />);

    await waitForPlans();
    fireEvent.click(screen.getAllByRole("button", { name: "Deactivate" })[0]!);

    const dialog = await screen.findByRole("dialog", { name: "Deactivate plan Plan 1?" });
    await waitFor(() => expect(dialog.textContent).toContain("1 open subscription"));
  });

  it("deactivates a single plan from its own dialog", async () => {
    setupActivePlans();
    payflowMock.setPlanActive.mockResolvedValue("tx-hash");

    render(<MerchantPage />);

    await waitForPlans();
    fireEvent.click(screen.getAllByRole("button", { name: "Deactivate" })[0]!);

    const dialog = await screen.findByRole("dialog", { name: "Deactivate plan Plan 1?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm: deactivate" }));

    await waitFor(() =>
      expect(payflowMock.setPlanActive).toHaveBeenCalledWith(MERCHANT, wallet.signXdr, 1, false),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the per-plan dialog open with the error on failure, and lets a retry succeed", async () => {
    setupActivePlans();
    payflowMock.setPlanActive
      .mockRejectedValueOnce(new Error("host error: insufficient fee"))
      .mockResolvedValueOnce("tx-hash");

    render(<MerchantPage />);

    await waitForPlans();
    fireEvent.click(screen.getAllByRole("button", { name: "Deactivate" })[0]!);

    const dialog = await screen.findByRole("dialog", { name: "Deactivate plan Plan 1?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm: deactivate" }));

    await waitFor(() => expect(dialog.textContent).toContain("host error: insufficient fee"));

    // Still open: a retry can be made without re-stating the confirmation.
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm: deactivate" }));
    await waitFor(() => expect(payflowMock.setPlanActive).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows a loading subscriber count instead of zero while plan stats are in flight", async () => {
    setupActivePlans();
    apiMock.planStats.mockImplementation(() => new Promise(() => {}));

    render(<MerchantPage />);

    await waitForPlans();
    fireEvent.click(screen.getAllByRole("button", { name: "Deactivate" })[0]!);

    const dialog = await screen.findByRole("dialog", { name: "Deactivate plan Plan 1?" });
    expect(within(dialog).getByText("Loading subscriber count…")).toBeTruthy();
  });

describe("MerchantPage plan stats", () => {
  it("shows the subscriber count on each plan card when stats are readable", async () => {
    setupActivePlans();
    apiMock.planStats
      .mockResolvedValueOnce({ subscriber_count: 7, total_collected: "10000000", cancellations: 0 })
      .mockResolvedValueOnce({ subscriber_count: 0, total_collected: "0", cancellations: 0 })
      .mockResolvedValueOnce(null);

    render(<MerchantPage />);

    await waitForPlans();
    // Plan 1 has 7 subscribers, plan 2 has zero, plan 3 has no stats source.
    await waitFor(() => {
      const contents = screen
        .getAllByText("Subscribers")
        .map((label) => label.parentElement?.textContent ?? "");
      expect(contents.some((c) => c.includes("7"))).toBe(true);
      expect(contents.some((c) => c.includes("0"))).toBe(true);
    });
    const contents = screen
      .getAllByText("Subscribers")
      .map((label) => label.parentElement?.textContent ?? "");
    expect(contents).toEqual(expect.arrayContaining(["Subscribers7", "Subscribers0"]));
  });

  it("shows a loading placeholder rather than a zero while plan stats are in flight", async () => {
    setupActivePlans();
    // planStats never settles, so the cards stay in the loading state.
    apiMock.planStats.mockImplementation(() => new Promise(() => {}));

    render(<MerchantPage />);

    await waitForPlans();
    expect(screen.getAllByText(/Loading plan stats/i).length).toBeGreaterThan(0);
  });
});
});
describe("MerchantPage revenue range selection", () => {
  const DAY = 86_400;

  function lastRevenueCall() {
    const calls = apiMock.merchantRevenue.mock.calls;
    return calls[calls.length - 1] as [string, { bucket?: string; from?: number; to?: number }];
  }

  it("defaults to 90 days and refetches when the range changes", async () => {
    apiMock.merchantRevenue.mockResolvedValue({ buckets: [] });
    render(<MerchantPage />);

    const range = (await screen.findByLabelText("Range")) as HTMLSelectElement;
    expect(range.value).toBe("90d");
    expect(Array.from(range.options).map((o) => o.value)).toEqual(["7d", "30d", "90d", "all"]);

    await waitFor(() => expect(apiMock.merchantRevenue).toHaveBeenCalled());
    const before = Math.floor(Date.now() / 1000);
    const first = lastRevenueCall();
    const firstNow = first[1].to;
    expect(first[1].bucket).toBe("day");
    expect(first[1].from).toBe(firstNow! - 90 * DAY);

    fireEvent.change(range, { target: { value: "7d" } });
    await waitFor(() => expect(apiMock.merchantRevenue).toHaveBeenCalledTimes(2));
    const second = lastRevenueCall();
    expect(second[1].from).toBe(second[1].to! - 7 * DAY);

    fireEvent.change(range, { target: { value: "30d" } });
    await waitFor(() => expect(apiMock.merchantRevenue).toHaveBeenCalledTimes(3));
    const third = lastRevenueCall();
    expect(third[1].from).toBe(third[1].to! - 30 * DAY);

    fireEvent.change(range, { target: { value: "all" } });
    await waitFor(() => expect(apiMock.merchantRevenue).toHaveBeenCalledTimes(4));
    const fourth = lastRevenueCall();
    expect(fourth[1]).not.toHaveProperty("from");
    expect(fourth[1].to).toBeGreaterThanOrEqual(before);
  });

  it("says all time in the subtitle and handles an empty result", async () => {
    apiMock.merchantRevenue.mockResolvedValue({ buckets: [] });
    render(<MerchantPage />);

    await waitFor(() => expect(apiMock.merchantRevenue).toHaveBeenCalled());
    fireEvent.change(await screen.findByLabelText("Range"), { target: { value: "all" } });
    await waitFor(() => expect(apiMock.merchantRevenue).toHaveBeenCalledTimes(2));

    expect(await screen.findByText("Net of the protocol fee, over all time.")).toBeTruthy();
    expect(await screen.findByText("Nothing settled in this period")).toBeTruthy();
  });

  it("shows a loading state until the range request resolves", async () => {
    apiMock.merchantRevenue.mockImplementation(() => new Promise(() => {}));
    render(<MerchantPage />);
    await waitFor(() => expect(apiMock.merchantRevenue).toHaveBeenCalled());
    expect(screen.getAllByText(/Loading revenue/).length).toBeGreaterThan(0);
  });

  it("shows the error explanation when the stats API cannot serve the range", async () => {
    apiMock.merchantRevenue.mockResolvedValue(null);
    render(<MerchantPage />);
    await waitFor(() => expect(apiMock.merchantRevenue).toHaveBeenCalled());
    expect(
      await screen.findByText(/Revenue history comes from the payflow indexer/),
    ).toBeTruthy();
  });
});
describe("MerchantPage CSV exports for plans and active mandates (#276)", () => {
  const SUB_A = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
  const SUB_B = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBWHF";

  let blobs: Blob[];

  beforeEach(() => {
    blobs = [];
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn((blob: Blob) => {
        blobs.push(blob);
        return `blob:export-${blobs.length}`;
      }),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 1, merchant: MERCHANT, name: "Starter", token: PLAN_TOKEN_XLM, amount: "10000000", period: 2_592_000, active: 1, ledger: 0, trial: 604800 },
        { id: 2, merchant: MERCHANT, name: "Growth, Plus", token: PLAN_TOKEN_USDC, amount: "20000000", period: 2_592_000, active: 0, ledger: 0 },
      ],
    });
    apiMock.mandatesFor.mockResolvedValue({
      mandates: [
        { id: 10, subscriber: SUB_A, merchant: MERCHANT, plan_id: 1, amount: "10000000", period: 2_592_000, next_charge: 1_900_000_000, last_charge: 1_800_000_000, charges_made: 2, max_charges: 12, fee_bps: 100, status: "Active", token: PLAN_TOKEN_XLM },
        { id: 11, subscriber: SUB_B, merchant: MERCHANT, plan_id: 2, amount: "20000000", period: 2_592_000, next_charge: 1_900_000_000, last_charge: 1_800_000_000, charges_made: 0, max_charges: 0, fee_bps: 100, status: "Paused", token: PLAN_TOKEN_USDC },
        { id: 12, subscriber: SUB_A, merchant: MERCHANT, plan_id: 1, amount: "10000000", period: 2_592_000, next_charge: 0, last_charge: 1_800_000_000, charges_made: 1, max_charges: 12, fee_bps: 100, status: "Cancelled", token: PLAN_TOKEN_XLM },
      ],
    });
  });

  it("downloads one CSV row per plan", async () => {
    render(<MerchantPage />);

    const button = await screen.findByRole("button", { name: "Export plans" });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button);

    await waitFor(() => expect(blobs).toHaveLength(1));
    const lines = (await blobs[0]!.text()).split("\n");
    expect(lines[0]).toBe(
      "plan id,plan name,token,token contract,amount,period seconds,active,trial seconds,subscribers",
    );
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe(
      `1,Starter,XLM,${PLAN_TOKEN_XLM},1,2592000,Active,604800,1`,
    );
    expect(lines[2]).toContain('"Growth, Plus"');
    expect(lines[2]).toContain(",Inactive,0,1");
  });

  it("downloads only currently active mandates", async () => {
    render(<MerchantPage />);

    const button = await screen.findByRole("button", { name: "Export active mandates" });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button);

    await waitFor(() => expect(blobs).toHaveLength(1));
    const lines = (await blobs[0]!.text()).split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("10,");
    expect(lines[1]).toContain("Active");
    expect(lines.join("\n")).not.toContain("11,");
    expect(lines.join("\n")).not.toContain("Cancelled");
  });

  it("disables both exports when there is nothing to download", async () => {
    apiMock.plans.mockResolvedValue({ plans: [] });
    apiMock.mandatesFor.mockResolvedValue({ mandates: [] });
    render(<MerchantPage />);

    const plansButton = await screen.findByRole("button", { name: "Export plans" });
    const mandatesButton = await screen.findByRole("button", { name: "Export active mandates" });
    await waitFor(() => {
      expect((plansButton as HTMLButtonElement).disabled).toBe(true);
      expect((mandatesButton as HTMLButtonElement).disabled).toBe(true);
    });
    expect(blobs).toHaveLength(0);
  });

  it("explains a download failure instead of silently doing nothing", async () => {
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: vi.fn(() => {
        throw new Error("blob unavailable");
      }),
    });
    render(<MerchantPage />);

    const button = await screen.findByRole("button", { name: "Export plans" });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button);

    expect(
      await screen.findByText("Could not build the plan export. Nothing was downloaded."),
    ).toBeTruthy();
  });
});

describe("MerchantPage plan performance table (#277)", () => {
  const NOW = Math.floor(Date.now() / 1000);

  beforeEach(() => {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 1, merchant: MERCHANT, name: "Starter", token: PLAN_TOKEN_XLM, amount: "10000000", period: 2_592_000, active: 1, ledger: 0 },
        { id: 2, merchant: MERCHANT, name: "Growth", token: PLAN_TOKEN_XLM, amount: "20000000", period: 2_592_000, active: 1, ledger: 0 },
      ],
    });
    apiMock.mandatesFor.mockResolvedValue({
      mandates: [
        { id: 10, subscriber: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", merchant: MERCHANT, plan_id: 1, amount: "10000000", period: 2_592_000, next_charge: NOW + 86_400, last_charge: NOW, charges_made: 1, max_charges: 0, fee_bps: 100, status: "Active", token: PLAN_TOKEN_XLM },
        { id: 11, subscriber: "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBWHF", merchant: MERCHANT, plan_id: 1, amount: "20000000", period: 2_592_000, next_charge: NOW + 86_400, last_charge: NOW, charges_made: 1, max_charges: 0, fee_bps: 100, status: "Active", token: PLAN_TOKEN_XLM },
        { id: 12, subscriber: "GCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCWHF", merchant: MERCHANT, plan_id: 1, amount: "10000000", period: 2_592_000, next_charge: 0, last_charge: NOW - 45 * 86_400, charges_made: 1, max_charges: 0, fee_bps: 100, status: "Cancelled", token: PLAN_TOKEN_XLM },
        { id: 13, subscriber: "GDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDWHF", merchant: MERCHANT, plan_id: 2, amount: "20000000", period: 2_592_000, next_charge: 0, last_charge: 0, charges_made: 0, max_charges: 0, fee_bps: 100, status: "Cancelled", token: PLAN_TOKEN_XLM },
      ],
    });
  });

  it("shows active subscribers, committed MRR and churn per plan and responds to the window", async () => {
    render(<MerchantPage />);

    const table = await screen.findByRole("table", {
      name: "Plan performance for the selected window",
    });
    expect(within(table).getByRole("columnheader", { name: "Plan" }).getAttribute("scope")).toBe("col");
    expect(within(table).getByRole("columnheader", { name: "Active subscribers" }).getAttribute("scope")).toBe("col");
    expect(within(table).getByRole("columnheader", { name: "Committed MRR" }).getAttribute("scope")).toBe("col");
    expect(within(table).getByRole("columnheader", { name: "Churn" }).getAttribute("scope")).toBe("col");

    const starter = within(table).getByRole("rowheader", { name: "Starter" }).closest("tr")!;
    expect(starter.textContent).toContain("2");
    expect(starter.textContent).toContain("3 XLM");
    expect(starter.textContent).toContain("33.3% (1 churned)");

    const growth = within(table).getByRole("rowheader", { name: "Growth" }).closest("tr")!;
    expect(growth.textContent).toContain("0");
    expect(growth.textContent).toContain("—");

    fireEvent.change(screen.getByLabelText("Window"), { target: { value: "30" } });
    await waitFor(() => {
      const row = within(table).getByRole("rowheader", { name: "Starter" }).closest("tr")!;
      expect(row.textContent).toContain("0% (0 churned)");
      expect(row.textContent).not.toContain("33.3%");
    });
  });
});

describe("MerchantPage onboarding empty state (#278)", () => {
  it("guides a new merchant to create the first plan and focuses the form", async () => {
    render(<MerchantPage />);

    expect(await screen.findByText("Create your first plan")).toBeTruthy();
    expect(screen.getByText("Start accepting payments")).toBeTruthy();
    const action = screen.getByRole("link", { name: "Create a plan" });
    expect(action.getAttribute("href")).toBe("#publish-plan");

    fireEvent.click(action);
    expect(document.activeElement).toBe(screen.getByLabelText("Plan name"));
  });
});

describe("MerchantPage duplicate plan action (#279)", () => {
  it("pre-fills the publish form with the plan preset, price, period and trial", async () => {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 7, merchant: MERCHANT, name: "Starter", token: PLAN_TOKEN_XLM, amount: "10000000", period: 2_592_000, active: 1, ledger: 0, trial: 604800 },
      ],
    });
    render(<MerchantPage />);

    await within(planList()).findByText("Starter");
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));

    expect((screen.getByLabelText("Plan name") as HTMLInputElement).value).toBe("Starter");
    expect((screen.getByLabelText(/price/i) as HTMLInputElement).value).toBe("1");
    expect((screen.getByLabelText("Billing period") as HTMLSelectElement).value).toBe("2592000");
    expect((screen.getByLabelText("Free trial") as HTMLSelectElement).value).toBe("604800");
    expect(screen.getByText(/Pre-filled from plan #7/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Plan name"));
  });

  it("translates a custom billing period into the custom period controls before publishing", async () => {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 8, merchant: MERCHANT, name: "Custom", token: PLAN_TOKEN_XLM, amount: "25000000", period: 1_209_600, active: 1, ledger: 0 },
      ],
    });
    render(<MerchantPage />);

    await within(planList()).findByText("Custom");
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));

    expect((screen.getByLabelText("Billing period") as HTMLSelectElement).value).toBe("custom");
    expect((screen.getByLabelText("Custom period") as HTMLInputElement).value).toBe("14");
    expect((screen.getByLabelText("Unit") as HTMLSelectElement).value).toBe("day");
    expect((screen.getByLabelText(/price/i) as HTMLInputElement).value).toBe("2.5");

    fireEvent.click(screen.getByRole("button", { name: "Publish plan" }));
    await waitFor(() =>
      expect(payflowMock.createPlan).toHaveBeenCalledWith(MERCHANT, wallet.signXdr, {
        token: PLAN_TOKEN_XLM,
        amount: 25_000_000n,
        period: 1_209_600,
        name: "Custom",
      }),
    );
    await waitFor(() => expect(screen.queryByText(/Pre-filled from plan #8/)).toBeNull());
  });
});

describe("MerchantPage plan create inline validation (#280)", () => {
  it("marks an over-long plan name invalid and links its clear message", async () => {
    render(<MerchantPage />);
    const publish = await fillPrice("1");
    const nameInput = screen.getByLabelText("Plan name");

    fireEvent.change(nameInput, { target: { value: "x".repeat(65) } });

    expect(nameInput.getAttribute("aria-invalid")).toBe("true");
    const describedBy = nameInput.getAttribute("aria-describedby");
    expect(describedBy).toBe("plan-name-error");
    expect(document.getElementById("plan-name-error")?.textContent).toMatch(/Too long/);
    expect(publish.disabled).toBe(true);
  });

  it("asks for a plan name once the field is touched and empty", async () => {
    render(<MerchantPage />);
    const publish = await fillPrice("1");
    const nameInput = screen.getByLabelText("Plan name");

    fireEvent.blur(nameInput);

    expect(screen.getByText("Enter a plan name.")).toBeTruthy();
    expect(nameInput.getAttribute("aria-invalid")).toBe("true");
    expect(nameInput.getAttribute("aria-describedby")).toBe("plan-name-error");
    expect(publish.disabled).toBe(true);
  });
});
/**
 * Issue #538: plan form validates all required fields.
 *
 * Each required field shows an error when it has bad input, and the submit
 * button stays disabled until name, price, and period are all valid.
 */
describe("MerchantPage plan form required-field validation (#538)", () => {
  it("Publish is disabled while the price field is untouched and empty", async () => {
    render(<MerchantPage />);
    const publish = (await screen.findByRole("button", {
      name: /publish plan/i,
    })) as HTMLButtonElement;
    expect(publish.disabled).toBe(true);
  });

  it("Publish is enabled once a valid price is entered with the default monthly period", async () => {
    render(<MerchantPage />);
    const publish = await fillPrice("5");
    expect(publish.disabled).toBe(false);
  });

  it("plan name error alert appears when the name exceeds MAX_NAME_LEN bytes", async () => {
    render(<MerchantPage />);
    const nameField = await screen.findByLabelText(/plan name/i);
    // MAX_NAME_LEN is mocked as 64 bytes; a 65-character ASCII string is too long.
    fireEvent.change(nameField, { target: { value: "x".repeat(65) } });
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("Publish stays disabled when the name is too long even with a valid price", async () => {
    render(<MerchantPage />);
    const publish = await fillPrice("5");
    const nameField = screen.getByLabelText(/plan name/i);
    fireEvent.change(nameField, { target: { value: "x".repeat(65) } });
    expect((publish as HTMLButtonElement).disabled).toBe(true);
  });

  it("price error is shown after blurring the price field without a value", async () => {
    render(<MerchantPage />);
    const field = (await screen.findByLabelText(/price/i)) as HTMLInputElement;
    fireEvent.blur(field);
    expect(await screen.findByText("Enter an amount.")).toBeTruthy();
    const publish = screen.getByRole("button", {
      name: /publish plan/i,
    }) as HTMLButtonElement;
    expect(publish.disabled).toBe(true);
  });

  it("Publish is disabled when a custom period has an invalid count", async () => {
    render(<MerchantPage />);
    const publish = await fillPrice("5");
    await chooseCustom("0");
    expect((publish as HTMLButtonElement).disabled).toBe(true);
  });

  it("Publish is enabled once custom period is set to a valid value", async () => {
    render(<MerchantPage />);
    const publish = await fillPrice("5");
    await chooseCustom("2", "week");
    expect((publish as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("MerchantPage panels", () => {
  it("shows the profile panel once however often the page re-renders", async () => {
    // Two sibling panels shared a key, so React left a copy behind each time.
    render(<MerchantPage />);
    const price = await screen.findByLabelText(/price/i);
    for (const value of ["1", "2", "3"]) {
      fireEvent.change(price, { target: { value } });
    }
    expect(screen.getAllByText("Merchant profile")).toHaveLength(1);
  });
});
