// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import HomePage from "@/app/page";
import SubscribePage from "@/app/subscribe/page";
import AccountPage from "@/app/account/page";
import MerchantPage from "@/app/merchant/page";
import ReceiptPage from "@/app/receipt/page";
import { PlanPageClient } from "@/app/plans/[id]/PlanPageClient";
import type { ApiMandate, ApiPlan } from "@/lib/api";
import type { ReceiptData } from "@/lib/receipt";

const FIXTURES = vi.hoisted(() => {
  const MERCHANT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";
  const SUBSCRIBER = "GAP6QFLXQD73URCC3EXU2WOQHIAREPCGMSIMKF5PFLLI5TR6HTMNDTIE";
  const TOKEN = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
  return {
    MERCHANT,
    SUBSCRIBER,
    TOKEN,
    PLAN: {
      id: 42,
      merchant: MERCHANT,
      name: "Pro Monthly",
      token: TOKEN,
      amount: "10000000",
      period: 2_592_000,
      active: 1,
      ledger: 0,
    },
    MANDATE: {
      id: 7,
      subscriber: SUBSCRIBER,
      merchant: MERCHANT,
      plan_id: 42,
      amount: "10000000",
      period: 2_592_000,
      next_charge: Math.floor(Date.now() / 1000) + 86_400,
      last_charge: 0,
      charges_made: 1,
      max_charges: 0,
      fee_bps: 100,
      status: "Active",
      token: TOKEN,
    },
  };
});
const MERCHANT = FIXTURES.MERCHANT;
const SUBSCRIBER = FIXTURES.SUBSCRIBER;

let search = "";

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
  stats: vi.fn(),
  recentCharges: vi.fn(),
  plans: vi.fn(),
  mandatesOf: vi.fn(),
  mandatesFor: vi.fn(),
  charges: vi.fn(),
  timeline: vi.fn(),
  vaultHistory: vi.fn(),
  webhooks: vi.fn(),
  addWebhook: vi.fn(),
  deleteWebhook: vi.fn(),
  testWebhook: vi.fn(),
  merchantSummary: vi.fn(),
  merchantRevenue: vi.fn(),
  merchantChurn: vi.fn(),
  merchantCohortRetention: vi.fn(),
  planStats: vi.fn(),
  health: vi.fn(),
  keeper: vi.fn(),
  stream: vi.fn(() => null),
}));

const payflowMock = vi.hoisted(() => ({
  feeBps: vi.fn(),
  vaultBalance: vi.fn(),
  deposit: vi.fn(),
  withdraw: vi.fn(),
  setPaused: vi.fn(),
  pauseUntil: vi.fn(),
  cancel: vi.fn(),
  subscribe: vi.fn(),
  getPlan: vi.fn(),
  getMandate: vi.fn(),
  supportsPlanRename: vi.fn(),
  createPlan: vi.fn(),
  setPlanActive: vi.fn(),
  getProfile: vi.fn(),
  charge: vi.fn(),
  endMandate: vi.fn(),
  merchantPlanCount: vi.fn(),
  deactivatePage: vi.fn(),
  planSubscriberCount: vi.fn(),
}));

const receiptMock = vi.hoisted(() => ({ loadReceipt: vi.fn() }));

const PLAN: ApiPlan = FIXTURES.PLAN;
const MANDATE: ApiMandate = FIXTURES.MANDATE;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
  useRouter: () => ({ prefetch: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  notFound: vi.fn(() => {
    throw new Error("notFound");
  }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: unknown }) => (
    <a href={typeof href === "string" ? href : "/"} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/wallet", () => ({ useWallet: () => wallet }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { api: apiMock, checkWebhookUrl: actual.checkWebhookUrl };
});
vi.mock("@/lib/payflow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/payflow")>();
  return {
    ...actual,
    payflow: payflowMock,
    MAX_NAME_LEN: 64,
    nameByteLength: (n: string) => n.length,
    mandateSupportsRefund: () => false,
    mandateRefundableAmount: () => null,
    mandatePauseUntil: () => null,
    mandateIsPastDue: () => false,
    mandatePastDueUntil: () => null,
  };
});
vi.mock("@/lib/lazy-payflow", () => ({
  payflow: payflowMock,
  loadPayflow: vi.fn(async () => ({
    vaultSupportsDepositFor: async () => false,
    checkTrustline: async () => true,
  })),
  server: { getHealth: async () => ({ latestLedger: 123 }), getTransaction: vi.fn().mockResolvedValue(null) },
}));
vi.mock("@/lib/payflow-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/payflow-core")>()),
  MAX_NAME_LEN: 64,
  nameByteLength: (n: string) => n.length,
  mandatePendingTransfer: () => null,
  mandatePauseUntil: () => null,
  mandateIsPastDue: () => false,
  mandatePastDueUntil: () => null,
  mandateSupportsRefund: () => false,
  mandateRefundableAmount: () => null,
  mandateSupportsTransfer: () => false,
  mandateSupportsSpendLimit: () => false,
  validateRecipient: () => null,
}));
vi.mock("@/lib/chain", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chain")>();
  return {
    ...actual,
    chainPlans: vi.fn(async () => [FIXTURES.PLAN]),
    chainPlansOf: vi.fn(async () => [FIXTURES.PLAN]),
    chainMandatesOf: vi.fn(async () => [FIXTURES.MANDATE]),
    chainMandatesFor: vi.fn(async () => [FIXTURES.MANDATE]),
    chainPlanSubscriberCount: vi.fn(async () => null),
    chainProtocolStats: vi.fn(async () => ({ plans: 12 })),
    chainMerchantSummary: vi.fn(() => ({
      merchant: MERCHANT,
      activeMandates: 0,
      totalCollected: null,
      chargeCount: 0,
      mrr: "0",
    })),
    chainMerchantMandatesPage: vi.fn(async () => ({ rows: [], total: 0 })),
    chainUnpaidMandates: vi.fn(async () => []),
    endable: vi.fn(() => false),
    mandateFunding: vi.fn(() => ({ status: "funded", shortfall: 0n })),
  };
});
vi.mock("@/lib/end-mandates", () => ({ endMandates: vi.fn() }));
vi.mock("@/lib/token", () => ({
  loadTokenMeta: vi.fn(async () => ({ symbol: "XLM", decimals: 7 })),
  metaFor: () => ({ symbol: "XLM", decimals: 7 }),
  useTokenMetas: () => new Map(),
  clearTokenMetaCache: () => {},
}));
vi.mock("@/lib/toml", () => ({
  useOrgName: () => "Acme Payments",
  useOrgMeta: () => ({ name: "Acme Payments", url: null, urlText: null }),
}));
vi.mock("@/lib/price", () => ({
  useXlmUsdPrice: () => ({ priceData: null }),
  formatUsdEstimate: vi.fn(),
  formatUsdcEstimate: vi.fn(),
}));
vi.mock("@/lib/network", () => ({
  useNetwork: () => ({
    network: {
      label: "Testnet",
      explorerBase: "https://stellar.expert/explorer/testnet",
      contracts: { planRegistry: FIXTURES.TOKEN, vault: FIXTURES.TOKEN, subscription: FIXTURES.TOKEN },
    },
    networks: [],
    select: vi.fn(),
  }),
}));
vi.mock("@/lib/config", () => ({
  config: {
    rpcUrl: "http://localhost:8000/rpc",
    rpcUrls: ["http://localhost:8000/rpc"],
    horizonUrl: "http://localhost:8081",
    networkPassphrase: "Test SDF Network ; September 2015",
    network: "TESTNET",
    apiUrl: "http://localhost:8080",
    basePath: "",
    readSource: FIXTURES.SUBSCRIBER,
    contracts: { planRegistry: FIXTURES.TOKEN, vault: FIXTURES.TOKEN, subscription: FIXTURES.TOKEN, token: FIXTURES.TOKEN },
    tokens: [],
  },
  explorerBase: "https://stellar.expert/explorer/testnet",
  requireContracts: () => {},
  DEFAULT_TOKENS: [],
}));
vi.mock("@/lib/receipt", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/receipt")>();
  return { ...actual, loadReceipt: receiptMock.loadReceipt };
});
vi.mock("@/lib/clipboard", () => ({ copyToClipboard: vi.fn() }));

const RECEIPT: ReceiptData = {
  txHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  mandateId: 7,
  date: "19 Oct 2026, 14:30 UTC",
  timestamp: 1_700_000_000_000,
  subscriber: SUBSCRIBER,
  merchant: MERCHANT,
  gross: 25_000_000n,
  fee: 250_000n,
  net: 24_750_000n,
  tokenMeta: { symbol: "XLM", decimals: 7 },
  chargeNumber: 1,
  totalCharges: 12,
  ledger: 54321,
  period: 2_592_000,
  planId: 42,
  source: "api",
};

beforeEach(() => {
  vi.clearAllMocks();
  search = "";
  wallet.address = null;
  wallet.networkMismatch = false;
  apiMock.isConfigured.mockReturnValue(true);
  apiMock.stats.mockResolvedValue({
    plans: 12,
    mandates: 45,
    activeMandates: 38,
    charges: 150,
    lastIndexedLedger: 54321,
  });
  apiMock.recentCharges.mockResolvedValue({ charges: [] });
  apiMock.plans.mockResolvedValue({ plans: [PLAN] });
  apiMock.mandatesOf.mockResolvedValue({ mandates: [MANDATE] });
  apiMock.mandatesFor.mockResolvedValue({ mandates: [MANDATE] });
  apiMock.charges.mockResolvedValue({ charges: [] });
  apiMock.timeline.mockResolvedValue({ events: [] });
  apiMock.vaultHistory.mockResolvedValue({ events: [] });
  apiMock.webhooks.mockResolvedValue([]);
  apiMock.merchantSummary.mockResolvedValue(null);
  apiMock.merchantRevenue.mockResolvedValue(null);
  apiMock.merchantChurn.mockResolvedValue(null);
  apiMock.merchantCohortRetention.mockResolvedValue(null);
  apiMock.planStats.mockResolvedValue(null);
  apiMock.health.mockResolvedValue(null);
  apiMock.keeper.mockResolvedValue(null);
  payflowMock.feeBps.mockResolvedValue(100);
  payflowMock.vaultBalance.mockResolvedValue(50_000_000n);
  payflowMock.getProfile.mockResolvedValue(null);
  payflowMock.getMandate.mockResolvedValue(null);
  payflowMock.supportsPlanRename.mockResolvedValue(false);
  payflowMock.merchantPlanCount.mockResolvedValue(0);
  payflowMock.planSubscriberCount.mockResolvedValue(0);
  receiptMock.loadReceipt.mockResolvedValue({ receipt: RECEIPT, apiAvailable: true, error: null });
});

afterEach(() => cleanup());

async function expectNoSeriousViolations(container: HTMLElement) {
  // jsdom has no Tailwind stylesheet, so axe's colour-contrast rule cannot
  // compute rendered colours here; contrast is covered by the dedicated
  // contrast tests. Every other serious/critical rule must pass.
  const results = await axe(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  const serious = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(
    serious.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => node.target.join(" ")),
    })),
  ).toEqual([]);
}

describe("automated accessibility checks (#183)", () => {
  it("covers the home page", async () => {
    const { container } = render(<HomePage />);
    await screen.findByText("12");
    await expectNoSeriousViolations(container);
  });

  it("covers the subscribe page", async () => {
    const { container } = render(<SubscribePage />);
    await screen.findByText("Pro Monthly");
    await expectNoSeriousViolations(container);
  });

  it("covers the account page", async () => {
    wallet.address = SUBSCRIBER;
    search = `address=${SUBSCRIBER}`;
    const { container } = render(<AccountPage />);
    await screen.findByText("Mandate #7");
    await expectNoSeriousViolations(container);
  });

  it("covers the merchant page", async () => {
    wallet.address = MERCHANT;
    const { container } = render(<MerchantPage />);
    await screen.findByRole("heading", { name: "Merchant dashboard" });
    await screen.findByRole("button", { name: "Publish plan" });
    await expectNoSeriousViolations(container);
  });

  it("covers the plan page", async () => {
    const { container } = render(<PlanPageClient planId="42" />);
    // The plan name is both the heading and the breadcrumb's current page, so
    // wait on the heading specifically.
    await screen.findByRole("heading", { name: "Pro Monthly" });
    await expectNoSeriousViolations(container);
  });

  it("covers the receipt page", async () => {
    search = `tx=${RECEIPT.txHash}&mandate=7`;
    const { container } = render(<ReceiptPage />);
    await screen.findByText("Payment Receipt");
    await expectNoSeriousViolations(container);
  });
});
