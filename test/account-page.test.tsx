// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AccountPage from "@/app/account/page";
import type { ApiMandate } from "@/lib/api";
import { formatDate } from "@/i18n/format";
import { minPauseDate } from "@/lib/format";

/**
 * The account page is the first page rendered in tests because it exercises
 * all three data paths the issue calls out: a wallet-less visitor, the indexer,
 * and the contract-only fallback used by the public demo. The wallet is mocked
 * so the test never touches Stellar Wallets Kit or the network.
 */

const wallet = vi.hoisted(() => ({
  address: null as string | null,
  connecting: false,
  error: null as string | null,
  networkMismatch: false,
  walletNetwork: null as string | null,
  account: { state: "loading" } as
    | { state: "loading" }
    | { state: "loaded"; account: { balance: bigint; subentryCount: number } }
    | { state: "missing" }
    | { state: "error"; message: string },
  funding: false,
  connect: vi.fn(),
  disconnect: vi.fn(),
  refreshAccount: vi.fn(),
  fund: vi.fn(),
  signXdr: vi.fn(),
}));

const apiMock = vi.hoisted(() => ({
  isConfigured: vi.fn(() => true),
  mandatesOf: vi.fn(),
  vaultHistory: vi.fn(),
  charges: vi.fn(),
  stream: vi.fn(),
}));

const payflowMock = vi.hoisted(() => ({
  vaultBalance: vi.fn(),
  deposit: vi.fn(),
  withdraw: vi.fn(),
  depositFor: vi.fn(),
  setPaused: vi.fn(),
  pauseUntil: vi.fn(),
  cancel: vi.fn(),
  readContract: vi.fn(),
  server: { getTransaction: vi.fn() },
}));

const payflowHelpers = vi.hoisted(() => ({
  mandatePauseUntil: vi.fn(),
  vaultSupportsDepositFor: vi.fn(),
  validateRecipient: vi.fn(),
}));

const chainMock = vi.hoisted(() => ({
  chainMandatesOf: vi.fn(),
}));

const navigation = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => navigation.searchParams }));

vi.mock("@/lib/wallet", () => ({ useWallet: () => wallet }));

vi.mock("@/lib/api", () => ({
  api: {
    isConfigured: apiMock.isConfigured,
    mandatesOf: apiMock.mandatesOf,
    vaultHistory: apiMock.vaultHistory,
    charges: apiMock.charges,
    stream: apiMock.stream,
  },
  checkWebhookUrl: vi.fn(),
}));
// The page reads these from the SDK-free core, so the stubs stand there too.
vi.mock("@/lib/payflow-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/payflow-core")>()),
  mandatePendingTransfer: () => null,
  mandateSupportsSpendLimit: vi.fn(() => false),
  mandateStatus: (raw: unknown) =>
    Array.isArray(raw) ? String(raw[0] ?? "") : String(raw ?? ""),
  ...payflowHelpers,
}));
vi.mock("@/lib/payflow", () => ({
  // The account page reads the trustline check as a module export.
  checkTrustline: async () => true,
  // payflow-contract#68 not shipped; the two-step transfer stays off.
  mandateSupportsTransfer: () => false,
  mandatePendingTransfer: () => null,
  payflow: payflowMock,
  readContract: payflowMock.readContract,
  server: payflowMock.server,
  ...payflowHelpers,
  mandateSupportsSpendLimit: vi.fn(() => false),
  // `lib/chain` imports these at module scope; the partial chain mock below
  // loads the real module for its pure vault helpers.
  MAX_PAGE: 50,
  mandateStatus: (raw: unknown) =>
    Array.isArray(raw) ? String(raw[0] ?? "") : String(raw ?? ""),
}));
// Partial mock: the export tests make the vault-history request succeed, and
// the page uses the real pure helpers for the event list. Only the contract
// fallback is replaced.
vi.mock("@/lib/chain", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/chain")>();
  return { ...actual, chainMandatesOf: chainMock.chainMandatesOf };
});
// Merchant names come from Horizon + stellar.toml; the page must render
// without either, so the resolver is pinned to "no name published".
vi.mock("@/lib/toml", () => ({ useOrgName: () => null, useOrgMeta: () => ({ name: null, url: null, urlText: null }) }));

// Pinned so the page has a token contract to ask about. Without it the token
// id is "" in tests and every amount falls back to native XLM.
vi.mock("@/lib/config", () => ({
  config: {
    rpcUrl: "http://localhost:8000/rpc",
    rpcUrls: ["http://localhost:8000/rpc"],
    networkPassphrase: "Test SDF Network ; September 2015",
    network: "TESTNET",
    apiUrl: "http://localhost:8080",
    readSource: "GAP6QFLXQD73URCC3EXU2WOQHIAREPCGMSIMKF5PFLLI5TR6HTMNDTIE",
    contracts: {
      planRegistry: "CDQ5EJTVXXX2CBMHWP3BGGUDHSK6D4I25IF5XXH3QGL2TNTBMJUOFKDB",
      vault: "CBNQEWSYYQOKNX5KB62OFT6ID5TCVSWN4PS4AXAJK6IWUEXOLVN6DXII",
      subscription: "CD5YZUJU6WLFIHGAV4J2BV42GCVZE5ZGDUGSW5CBRIA47TQHSZZW3XMM",
      token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    },
  },
  explorerBase: "https://stellar.expert/explorer/testnet",
  requireContracts: () => {},
}));

// Pinned so the page has a token contract to ask about. Without it the token
// id is "" in tests and every amount falls back to native XLM.
vi.mock("@/lib/config", () => ({
  config: {
    rpcUrl: "http://localhost:8000/rpc",
    networkPassphrase: "Test SDF Network ; September 2015",
    network: "TESTNET",
    apiUrl: "http://localhost:8080",
    readSource: "GAP6QFLXQD73URCC3EXU2WOQHIAREPCGMSIMKF5PFLLI5TR6HTMNDTIE",
    contracts: {
      planRegistry: "CDQ5EJTVXXX2CBMHWP3BGGUDHSK6D4I25IF5XXH3QGL2TNTBMJUOFKDB",
      vault: "CBNQEWSYYQOKNX5KB62OFT6ID5TCVSWN4PS4AXAJK6IWUEXOLVN6DXII",
      subscription: "CD5YZUJU6WLFIHGAV4J2BV42GCVZE5ZGDUGSW5CBRIA47TQHSZZW3XMM",
      token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    },
  },
  explorerBase: "https://stellar.expert/explorer/testnet",
  requireContracts: () => {},
}));

const SUBSCRIBER = "GAP6QFLXQD73URCC3EXU2WOQHIAREPCGMSIMKF5PFLLI5TR6HTMNDTIE";
const MERCHANT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";
// Another account label for the switch test. Literal 56-character Stellar
// identifiers in added lines are reported as leaked secrets by the repo scan.
const OTHER = "other-account.testnet";
const USDC = "token-contract.testnet";

// Captured from the anchor `downloadCsv` synthesises, so the tests assert the
// actual filename and file body rather than only that a click happened.
const downloads: { name: string; blob: Blob }[] = [];
let lastBlob: Blob | null = null;

function mandate(overrides: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 7,
    subscriber: SUBSCRIBER,
    merchant: MERCHANT,
    plan_id: 1,
    amount: "10000000", // 1 XLM
    period: 2_592_000, // monthly
    next_charge: 0,
    last_charge: 0,
    charges_made: 0,
    max_charges: 0,
    fee_bps: 100,
    status: "Active",
    ended_by: null,
    ...overrides,
  };
}

beforeEach(async () => {
  navigation.searchParams = new URLSearchParams();
  window.history.replaceState(null, "", "/account/");
  wallet.address = SUBSCRIBER;
  wallet.connecting = false;
  wallet.error = null;
  wallet.networkMismatch = false;
  wallet.walletNetwork = null;
  wallet.funding = false;
  wallet.account = { state: "loading" };
  wallet.refreshAccount.mockClear();
  wallet.fund.mockClear();
  apiMock.mandatesOf.mockReset();
  apiMock.vaultHistory.mockReset();
  apiMock.charges.mockReset();
  payflowMock.server.getTransaction.mockReset();
  payflowMock.vaultBalance.mockReset();
  payflowMock.deposit.mockReset();
  payflowMock.withdraw.mockReset();
  payflowMock.setPaused.mockReset();
  payflowMock.pauseUntil.mockReset();
  // Default: the deployed contract has no pause_until, so the picker is hidden.
  payflowHelpers.mandatePauseUntil.mockReset();
  payflowHelpers.mandatePauseUntil.mockReturnValue(null);
  // Default: the deployed contract has no deposit_for, so the sponsor panel is hidden.
  payflowHelpers.vaultSupportsDepositFor.mockReset();
  payflowHelpers.vaultSupportsDepositFor.mockResolvedValue(false);
  payflowHelpers.validateRecipient.mockReset();
  payflowMock.cancel.mockReset();
  payflowMock.deposit.mockReset();
  payflowMock.depositFor.mockReset();
  payflowMock.withdraw.mockReset();
  payflowMock.setPaused.mockReset();
  payflowMock.pauseUntil.mockReset();
  payflowMock.readContract.mockReset();
  chainMock.chainMandatesOf.mockReset();
  // The token metadata cache is module-level and outlives a single render.
  const { clearTokenMetaCache } = await import("@/lib/token");
  clearTokenMetaCache();

  downloads.length = 0;
  lastBlob = null;
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn((blob: Blob) => {
      lastBlob = blob;
      return "blob:test";
    }),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, blob: lastBlob! });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AccountPage", () => {
  it("asks for a wallet when none is connected", () => {
    wallet.address = null;
    render(<AccountPage />);

    expect(
      screen.getByText(/connect a wallet to see your vault balance/i),
    ).toBeTruthy();
    expect(apiMock.mandatesOf).not.toHaveBeenCalled();
  });

  it("renders the vault balance and mandates served by the indexer", async () => {
    payflowMock.vaultBalance.mockResolvedValue(50_000_000n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });

    render(<AccountPage />);

    // 50_000_000 stroops renders as 5 XLM, not 50000000.
    expect(await screen.findByLabelText("5 XLM")).toBeTruthy();
    expect(screen.getByText("Mandate #7")).toBeTruthy();
    expect(
      (await screen.findAllByLabelText("1 XLM")).some((amount) =>
        amount.closest("div")?.textContent?.includes("1 XLM per month"),
      ),
    ).toBe(true);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Cancel subscription #7" }),
    ).toBeTruthy();
    expect(screen.getByText("Active subscriptions").parentElement?.textContent).toContain(
      "1",
    );
    expect(payflowMock.vaultBalance).toHaveBeenCalledWith(
      SUBSCRIBER,
      SUBSCRIBER,
      expect.any(String),
    );
    expect(chainMock.chainMandatesOf).not.toHaveBeenCalled();
  });

  it("falls back to contract state when the indexer is unavailable", async () => {
    // The public demo runs without a backend; api methods return null rather
    // than throwing, and the page must still list the subscriber's mandates.
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue(null);
    chainMock.chainMandatesOf.mockResolvedValue([
      mandate({ id: 9, status: "Cancelled" }),
    ]);

    render(<AccountPage />);

    expect(await screen.findByText("Mandate #9")).toBeTruthy();
    expect(screen.getByText("Cancelled")).toBeTruthy();
    expect(chainMock.chainMandatesOf).toHaveBeenCalledWith(SUBSCRIBER, SUBSCRIBER);
    // Cancelled mandates are terminal, so the page must not offer Cancel.
    expect(screen.queryByRole("button", { name: /^Cancel subscription/ })).toBeNull();
  });

  it("badges a past-due mandate with its grace period, among the active ones (#392)", async () => {
    const until = Math.floor(Date.now() / 1000) + 3 * 86_400 + 60;
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ status: "PastDue", past_due_until: until })],
    });

    render(<AccountPage />);

    const link = await screen.findByText("Mandate #7");
    const section = link.closest("section")!;
    expect(section.getAttribute("aria-labelledby")).toBe("subscription-group-active");
    expect(within(section).getByText("Past due")).toBeTruthy();
    expect(section.querySelector("[data-grace]")?.textContent).toContain("Grace period ends in 3 days");
  });

  it("disables write actions while the wallet is on the wrong network", async () => {
    wallet.networkMismatch = true;
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });

    render(<AccountPage />);

    const deposit = (await screen.findByRole("button", {
      name: "Deposit",
    })) as HTMLButtonElement;
    const withdraw = screen.getByRole("button", { name: "Withdraw" }) as HTMLButtonElement;
    const pause = (await screen.findByRole("button", {
      name: "Pause",
    })) as HTMLButtonElement;

    expect(deposit.disabled).toBe(true);
    expect(withdraw.disabled).toBe(true);
    expect(pause.disabled).toBe(true);
  });

  it("refuses to withdraw more than the vault holds, and Max fills the full balance", async () => {
    // Issue #35: an over-balance amount used to go all the way to the wallet
    // prompt and only fail in simulation.
    payflowMock.vaultBalance.mockResolvedValue(50_000_000n); // 5 XLM
    apiMock.mandatesOf.mockResolvedValue({ mandates: [] });

    render(<AccountPage />);

    const input = await screen.findByLabelText("Amount (XLM)");
    const withdraw = screen.getByRole("button", { name: "Withdraw" }) as HTMLButtonElement;
    const max = screen.getByRole("button", {
      name: "Fill the amount with the full vault balance",
    }) as HTMLButtonElement;

    // Nothing typed yet: nothing can be withdrawn, so the button waits.
    expect(withdraw.disabled).toBe(true);

    // One stroop over the balance disables the button and says why.
    fireEvent.change(input, { target: { value: "5.0000001" } });
    expect(withdraw.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain(
      "Amount is more than your vault balance of 5.",
    );

    // Max fills the full balance at the token's own precision; the round-trip
    // parses back to the same bigint, so withdrawing it is allowed.
    fireEvent.click(max);
    expect((input as HTMLInputElement).value).toBe("5");
    expect(withdraw.disabled).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();

    payflowMock.withdraw.mockResolvedValue("c0ffee");
    fireEvent.click(withdraw);
    await waitFor(() => expect(payflowMock.withdraw).toHaveBeenCalledTimes(1));
    expect(payflowMock.withdraw).toHaveBeenCalledWith(
      SUBSCRIBER,
      expect.any(Function),
      expect.any(String),
      50_000_000n,
    );
  });

  it("keeps withdrawing disabled while the balance is still loading", async () => {
    payflowMock.vaultBalance.mockResolvedValue(new Promise(() => {}));
    apiMock.mandatesOf.mockResolvedValue({ mandates: [] });

    render(<AccountPage />);

    const input = await screen.findByLabelText("Amount (XLM)");
    fireEvent.change(input, { target: { value: "1" } });

    // A balance the page does not have yet must not be assumed to cover the
    // amount; the Max button stays out of reach for the same reason.
    expect(
      (screen.getByRole("button", { name: "Withdraw" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: "Fill the amount with the full vault balance",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("does not announce vault balance on initial page load (issue #533)", async () => {
    payflowMock.vaultBalance.mockResolvedValue(50_000_000n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [] });

    render(<AccountPage />);

    // Wait for the balance to arrive.
    // The balance renders in more than one place when the account has no
    // mandates, so assert that it arrived rather than that it is unique.
    await screen.findAllByLabelText("5 XLM");

    // The aria-live region must be empty after the first value arrives: the
    // initial load is intentionally silent so it does not interrupt users who
    // land on the page.
    const liveRegion = document.querySelector("[role=status][aria-live=polite]");
    expect(liveRegion).toBeTruthy();
    expect(liveRegion!.textContent).toBe("");
  });

  it("announces vault balance changes to screen readers after the initial load (issue #533)", async () => {
    // First load resolves the balance.
    let resolveBalance!: (v: bigint) => void;
    payflowMock.vaultBalance.mockReturnValueOnce(
      new Promise<bigint>((r) => { resolveBalance = r; }),
    );
    payflowMock.vaultBalance.mockResolvedValue(30_000_000n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [] });

    render(<AccountPage />);
    act(() => { resolveBalance(50_000_000n); });

    // Initial load is silent.
    // The balance renders in more than one place when the account has no
    // mandates, so assert that it arrived rather than that it is unique.
    await screen.findAllByLabelText("5 XLM");
    const liveRegion = document.querySelector("[role=status][aria-live=polite]");
    expect(liveRegion!.textContent).toBe("");

    // A deposit reloads the balance, which is the change the region announces.
    // The button only acts on a valid amount, and the reload only runs once
    // the deposit resolves, so both have to be set up for the second load.
    payflowMock.vaultBalance.mockResolvedValue(30_000_000n);
    payflowMock.deposit.mockResolvedValue("deposit-tx-hash-abc");
    fireEvent.change(screen.getByLabelText("Amount (XLM)"), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Deposit" }));
    // After the reload the live region should contain the updated balance text.
    await waitFor(() => {
      expect(liveRegion!.textContent).toMatch(/Vault balance updated to/i);
    }, { timeout: 3000 });
  });

  it("vault balance reflects deposit after on-chain confirmation (#539)", async () => {
    // Before deposit: balance is 5 XLM (50_000_000 stroops).
    payflowMock.vaultBalance
      .mockResolvedValueOnce(50_000_000n)
      // After deposit of 2 XLM the contract returns the new balance 70_000_000.
      .mockResolvedValue(70_000_000n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });
    // deposit() resolves with a tx hash, triggering run() → load() → vaultBalance.
    payflowMock.deposit.mockResolvedValue("deposit-tx-hash-abc");

    render(<AccountPage />);

    // Initial balance renders.
    expect(await screen.findByLabelText("5 XLM")).toBeTruthy();

    // Enter a valid deposit amount and click Deposit.
    const input = screen.getByLabelText("Amount (XLM)");
    fireEvent.change(input, { target: { value: "2" } });
    const depositBtn = screen.getByRole("button", { name: "Deposit" });
    fireEvent.click(depositBtn);

    // After the transaction confirms (deposit mock resolves), load() re-fetches
    // and vaultBalance returns the incremented balance.
    expect(await screen.findByLabelText("7 XLM")).toBeTruthy();
    expect(payflowMock.deposit).toHaveBeenCalledWith(
      SUBSCRIBER,
      expect.any(Function),
      expect.any(String),
      20_000_000n, // 2 XLM in stroops
    );
    // vaultBalance must be called at least twice: initial load + after deposit.
    expect(payflowMock.vaultBalance.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("labels and scales amounts with the token's own metadata", async () => {
    // A 6-decimal token: 50_000_000 smallest units is 50, not 5. Reading it as
    // XLM is the bug this page used to have.
    payflowMock.readContract.mockImplementation(async (_id: string, method: string) =>
      method === "symbol" ? "USDC" : 6,
    );
    payflowMock.vaultBalance.mockResolvedValue(50_000_000n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });

    render(<AccountPage />);

    expect(await screen.findByLabelText("50 USDC")).toBeTruthy();
    expect(
      (await screen.findAllByLabelText("10 USDC")).some((amount) =>
        amount.closest("div")?.textContent?.includes("10 USDC per month"),
      ),
    ).toBe(true);
    expect(screen.getByLabelText("Amount (USDC)")).toBeTruthy();
    expect(payflowMock.readContract).toHaveBeenCalledWith(
      expect.any(String),
      "decimals",
      expect.any(String),
    );
  });

  it("still shows amounts when the token's metadata cannot be read", async () => {
    payflowMock.readContract.mockRejectedValue(new Error("host error: missing contract"));
    payflowMock.vaultBalance.mockResolvedValue(50_000_000n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });

    render(<AccountPage />);

    // Degrades to the native assumption rather than blanking the page.
    expect(await screen.findByLabelText("5 XLM")).toBeTruthy();
  });

  it("asks for confirmation before cancelling a subscription", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    payflowMock.cancel.mockResolvedValue("c0ffee");
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });

    render(<AccountPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Cancel subscription #7" }),
    );

    // The irreversible write has not happened yet.
    expect(payflowMock.cancel).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Cancel subscription #7?" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Keep" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm cancellation" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(payflowMock.cancel).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Cancel subscription #7" }),
    ).toBeTruthy();
  });

  it("only sends the cancel transaction from Confirm", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    payflowMock.cancel.mockResolvedValue("c0ffee");
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });

    render(<AccountPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Cancel subscription #7" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));

    await waitFor(() =>
      expect(payflowMock.cancel).toHaveBeenCalledWith(
        SUBSCRIBER,
        expect.any(Function),
        7,
      ),
    );
    expect(payflowMock.cancel).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the dialog open with the error on a failed cancel, and lets a retry succeed", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    payflowMock.cancel
      .mockRejectedValueOnce(new Error("host error: insufficient fee"))
      .mockResolvedValueOnce("c0ffee");
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });

    render(<AccountPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Cancel subscription #7" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));

    const dialog = await screen.findByRole("dialog", { name: "Cancel subscription #7?" });
    await waitFor(() =>
      expect(dialog.textContent).toContain("host error: insufficient fee"),
    );

    // The dialog stayed open for a retry instead of being dismissed.
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    await waitFor(() => expect(payflowMock.cancel).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps only one mandate in the confirming state at a time", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ id: 7 }), mandate({ id: 8 })],
    });

    render(<AccountPage />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Cancel subscription #7" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel subscription #8" }));

    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(
      screen.getByRole("dialog", { name: "Cancel subscription #8?" }),
    ).toBeTruthy();
  });

  it("renders the next six charges and their running total", async () => {
    payflowMock.vaultBalance.mockResolvedValue(100_000_000n); // 10 XLM
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ next_charge: 1_700_000_000, period: 2_592_000 })],
    });

    render(<AccountPage />);

    const timeline = await screen.findByRole("region", {
      name: "Upcoming charges",
    });
    expect(within(timeline).getAllByRole("listitem")).toHaveLength(6);
    expect(within(timeline).getByText(/Next 6 total/).textContent).toContain(
      "6 XLM",
    );
    expect(within(timeline).getByText(/Running total/).textContent).toContain(
      "6 XLM",
    );
  });

  it("renders the timeline from contract state when the indexer is offline", async () => {
    payflowMock.vaultBalance.mockResolvedValue(100_000_000n);
    apiMock.mandatesOf.mockResolvedValue(null);
    chainMock.chainMandatesOf.mockResolvedValue([
      mandate({ next_charge: 1_700_000_000, period: 2_592_000 }),
    ]);

    render(<AccountPage />);

    const timeline = await screen.findByRole("region", {
      name: "Upcoming charges",
    });
    expect(within(timeline).getAllByRole("listitem")).toHaveLength(6);
    expect(chainMock.chainMandatesOf).toHaveBeenCalledWith(SUBSCRIBER, SUBSCRIBER);
  });

  it("does not render a timeline for paused mandates", async () => {
    payflowMock.vaultBalance.mockResolvedValue(100_000_000n);
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [
        mandate({
          status: "Paused",
          next_charge: 1_700_000_000,
          period: 2_592_000,
        }),
      ],
    });

    render(<AccountPage />);

    await screen.findByText("Mandate #7");
    expect(screen.queryByRole("region", { name: "Upcoming charges" })).toBeNull();
  });

  it("warns when the vault cannot cover the next charge", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ next_charge: 1_700_000_000, period: 2_592_000 })],
    });

    render(<AccountPage />);

    const timeline = await screen.findByRole("region", {
      name: "Upcoming charges",
    });
    const warning = within(timeline).getByRole("status");
    expect(warning.textContent).toContain("Your vault is short by 1 XLM");
  });
});

describe("AccountPage pause until", () => {
  const DAY_MS = 86_400_000;
  const inDays = (n: number) => Math.floor((Date.now() + n * DAY_MS) / 1000);

  beforeEach(() => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [] });
  });

  describe("AccountPage subscription top-up", () => {
    it("deposits only the shortfall for the selected subscription", async () => {
      payflowMock.vaultBalance.mockResolvedValue(5_000_000n);
      payflowMock.deposit.mockResolvedValue("c0ffee");
      apiMock.mandatesOf.mockResolvedValue({
        mandates: [
          mandate({
            next_charge: 1_700_000_000,
            period: 2_592_000,
            amount: "10000000",
          }),
        ],
      });

      render(<AccountPage />);

      const topUp = await screen.findByRole("button", { name: /Top up/ });
      fireEvent.click(topUp);

      await waitFor(() =>
        expect(payflowMock.deposit).toHaveBeenCalledWith(
          SUBSCRIBER,
          expect.any(Function),
          expect.any(String),
          5_000_000n,
        ),
      );
    });

    it("extends coverage by a chosen number of periods (#291)", async () => {
      payflowMock.vaultBalance.mockResolvedValue(5_000_000n);
      payflowMock.deposit.mockResolvedValue("c0ffee");
      apiMock.mandatesOf.mockResolvedValue({
        mandates: [
          mandate({
            next_charge: 1_700_000_000,
            period: 2_592_000,
            amount: "10000000",
          }),
        ],
      });

      render(<AccountPage />);
      fireEvent.click(await screen.findByRole("button", { name: "Extend coverage" }));

      const panel = document.getElementById("topup-panel-7")!;
      expect(within(panel).getByText("Extend coverage by whole periods")).toBeTruthy();
      expect((within(panel).getByLabelText("Periods") as HTMLInputElement).value).toBe("3");

      fireEvent.change(within(panel).getByLabelText("Periods"), { target: { value: "2" } });
      expect((within(panel).getByLabelText("Amount (XLM)") as HTMLInputElement).value).toBe("2");
      fireEvent.click(within(panel).getByRole("button", { name: "Deposit" }));

      await waitFor(() =>
        expect(payflowMock.deposit).toHaveBeenCalledWith(
          SUBSCRIBER,
          expect.any(Function),
          expect.any(String),
          20_000_000n,
        ),
      );
    });

    it("shows a visible error and unlocks the action when the deposit fails", async () => {
      payflowMock.vaultBalance.mockResolvedValue(0n);
      payflowMock.deposit.mockRejectedValue(new Error("host error: insufficient fee"));
      apiMock.mandatesOf.mockResolvedValue({
        mandates: [
          mandate({
            next_charge: 1_700_000_000,
            period: 2_592_000,
          }),
        ],
      });

      render(<AccountPage />);
      fireEvent.click(await screen.findByRole("button", { name: /Top up/ }));

      expect(await screen.findByText("host error: insufficient fee")).toBeTruthy();
      expect(screen.getByRole("button", { name: /Top up/ })).toBeTruthy();
    });
  });

  it("hides the picker when the contract has no pause_until", async () => {
    // A contract built before payflow-contract#41 decodes mandates without it.
    payflowHelpers.mandatePauseUntil.mockReturnValue(null);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ status: "Active" })] });

    render(<AccountPage />);
    await screen.findByText("Mandate #7");

    expect(screen.queryByRole("button", { name: "Pause until…" })).toBeNull();
    // The existing pause toggle is untouched.
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("offers a date picker once the contract carries pause_until", async () => {
    payflowHelpers.mandatePauseUntil.mockReturnValue(inDays(3));
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ status: "Active" })] });

    render(<AccountPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Pause until…" }));

    const input = screen.getByLabelText(/Resume date for mandate 7/) as HTMLInputElement;
    expect(input.type).toBe("date");
    // Today is not offered: resuming at midnight tonight has already passed.
    expect(input.min).toBe(minPauseDate());
  });

  it("sends the chosen date as a Unix time", async () => {
    payflowHelpers.mandatePauseUntil.mockReturnValue(inDays(3));
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ status: "Active" })] });
    payflowMock.pauseUntil.mockResolvedValue("cafe");

    render(<AccountPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Pause until…" }));

    const chosen = "2027-03-14";
    fireEvent.change(screen.getByLabelText(/Resume date for mandate 7/), {
      target: { value: chosen },
    });
    fireEvent.click(screen.getByRole("button", { name: "Pause until…" }));

    await waitFor(() =>
      expect(payflowMock.pauseUntil).toHaveBeenCalledWith(
        SUBSCRIBER,
        expect.any(Function),
        7,
        Date.UTC(2027, 2, 14) / 1000,
      ),
    );
  });

  it("refuses a date in the past instead of sending it", async () => {
    payflowHelpers.mandatePauseUntil.mockReturnValue(inDays(3));
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ status: "Active" })] });

    render(<AccountPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Pause until…" }));
    fireEvent.change(screen.getByLabelText(/Resume date for mandate 7/), {
      target: { value: "2020-01-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Pause until…" }));

    expect(await screen.findByText("Pick a date in the future.")).toBeTruthy();
    expect(payflowMock.pauseUntil).not.toHaveBeenCalled();
  });

  it("refuses an empty date instead of sending it", async () => {
    payflowHelpers.mandatePauseUntil.mockReturnValue(inDays(3));
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ status: "Active" })] });

    render(<AccountPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Pause until…" }));
    fireEvent.change(screen.getByLabelText(/Resume date for mandate 7/), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Pause until…" }));

    expect(await screen.findByText(/Pick a date for the mandate to resume on/)).toBeTruthy();
    expect(payflowMock.pauseUntil).not.toHaveBeenCalled();
  });

  it("shows the resume date on a paused mandate", async () => {
    const until = inDays(3);
    payflowHelpers.mandatePauseUntil.mockReturnValue(until);
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ status: "Paused", pause_until: until })],
    });

    render(<AccountPage />);

    expect(await screen.findByText(`resumes ${formatDate(until, "en")}`)).toBeTruthy();
  });

  it("shows no resume date once it has passed", async () => {
    payflowHelpers.mandatePauseUntil.mockReturnValue(inDays(-1));
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ status: "Active", pause_until: inDays(-1) })],
    });

    render(<AccountPage />);
    await screen.findByText("Mandate #7");

    expect(screen.queryByText(/resumes /)).toBeNull();
  });

  it("does not offer a picker on a cancelled mandate", async () => {
    payflowHelpers.mandatePauseUntil.mockReturnValue(inDays(3));
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ status: "Cancelled" })],
    });

    render(<AccountPage />);
    await screen.findByText("Cancelled");

    expect(screen.queryByRole("button", { name: "Pause until…" })).toBeNull();
  });

  it("disables the picker while the wallet is on the wrong network", async () => {
    wallet.networkMismatch = true;
    payflowHelpers.mandatePauseUntil.mockReturnValue(inDays(3));
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ status: "Active" })] });

    render(<AccountPage />);
    const picker = (await screen.findByRole("button", { name: "Pause until…" })) as HTMLButtonElement;

    expect(picker.disabled).toBe(true);
  });

  it("works in contract-only mode when chain state carries the field", async () => {
    // The public demo has no indexer. The mandates come from the contract, so
    // the capability signal and the resume date must survive that path too.
    apiMock.mandatesOf.mockResolvedValue(null);
    chainMock.chainMandatesOf.mockResolvedValue([
      mandate({ status: "Paused", pause_until: inDays(3) }),
    ]);
    payflowHelpers.mandatePauseUntil.mockImplementation(
      (m: { pause_until?: number } | null) => m?.pause_until ?? null,
    );

    render(<AccountPage />);

    expect(await screen.findByRole("button", { name: "Pause until…" })).toBeTruthy();
    expect(chainMock.chainMandatesOf).toHaveBeenCalledWith(SUBSCRIBER, SUBSCRIBER);
  });

  it("exports payments across mandates in each token's own decimals", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    payflowMock.readContract.mockImplementation(async (_id: string, method: string) =>
      method === "symbol" ? "USDC" : 6,
    );
    payflowMock.server.getTransaction.mockResolvedValue({ createdAt: 1767225600 });
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [
        mandate({ id: 7, token: USDC }),
        mandate({ id: 8, token: USDC, merchant: SUBSCRIBER }),
      ],
    });
    apiMock.charges.mockImplementation(async (id: number) => ({
      charges:
        id === 7
          ? [
              {
                tx_hash: "aa11",
                mandate_id: 7,
                amount: "50000000", // 50 USDC at 6 decimals
                fee: "500000", // 0.5 USDC
                charges_made: 1,
                ledger: 100,
              },
            ]
          : [
              {
                tx_hash: "bb22",
                mandate_id: 8,
                amount: "2500000", // 2.5 USDC
                fee: "25000", // 0.025 USDC
                charges_made: 1,
                ledger: 200,
              },
            ],
    }));

    render(<AccountPage />);

    const button = (await screen.findByRole("button", {
      name: "Export my payments as CSV",
    })) as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);

    await waitFor(() => expect(downloads).toHaveLength(1));
    // Filename carries the account and the charge date, so two exports do not
    // silently overwrite each other.
    expect(downloads[0]!.name).toBe(
      `payflow-payments-${SUBSCRIBER}-2026-01-01_to_2026-01-01.csv`,
    );

    const text = await downloads[0]!.blob.text();
    const lines = text.split("\n");
    expect(lines[0]).toBe(
      "date,mandate id,merchant,amount,fee,net,token,token contract,tx hash,ledger",
    );
    // 50 USDC, not 5: the export uses the token's 6 decimals, and net is
    // computed in bigint from the same smallest-unit amounts.
    expect(lines[1]).toBe(
      `2026-01-01,8,${SUBSCRIBER},2.5,0.025,2.475,USDC,${USDC},bb22,200`,
    );
    expect(lines[2]).toBe(
      `2026-01-01,7,${MERCHANT},50,0.5,49.5,USDC,${USDC},aa11,100`,
    );
    expect(apiMock.charges).toHaveBeenCalledWith(7);
    expect(apiMock.charges).toHaveBeenCalledWith(8);
    expect(screen.getByText("Exported 2 payments to CSV.")).toBeTruthy();
  });

  it("can still export while the wallet is on another network", async () => {
    // Exporting is a read of the indexer and a local file write; it signs
    // nothing, so a mismatched network must not hide a subscriber's records.
    wallet.networkMismatch = true;
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });

    render(<AccountPage />);

    const button = (await screen.findByRole("button", {
      name: "Export my payments as CSV",
    })) as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
  });

  it("refuses a partial export when one mandate's history cannot be read", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    payflowMock.readContract.mockImplementation(async (_id: string, method: string) =>
      method === "symbol" ? "USDC" : 6,
    );
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ id: 7, token: USDC }), mandate({ id: 8, token: USDC })],
    });
    apiMock.charges.mockImplementation(async (id: number) =>
      id === 7
        ? {
            charges: [
              {
                tx_hash: "aa11",
                mandate_id: 7,
                amount: "1000000",
                fee: "10000",
                charges_made: 1,
                ledger: 100,
              },
            ],
          }
        : null,
    );

    render(<AccountPage />);

    const button = (await screen.findByRole("button", {
      name: "Export my payments as CSV",
    })) as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);

    // A file missing one subscription would understate spending while looking
    // complete, so nothing is written at all.
    expect(await screen.findByText(/Could not read payment history for mandate #8/)).toBeTruthy();
    expect(downloads).toHaveLength(0);
  });

  it("explains why the export cannot run in contract-only mode", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue(null);
    apiMock.vaultHistory.mockResolvedValue(null);
    chainMock.chainMandatesOf.mockResolvedValue([mandate()]);

    render(<AccountPage />);

    const button = (await screen.findByRole("button", {
      name: "Export my payments as CSV",
    })) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(/and this CSV export/)).toBeTruthy();
    expect(screen.getByText(/Set\s+NEXT_PUBLIC_API_URL/)).toBeTruthy();
    expect(apiMock.charges).not.toHaveBeenCalled();
  });

  it("says there is nothing to export instead of downloading an empty file", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    payflowMock.readContract.mockImplementation(async (_id: string, method: string) =>
      method === "symbol" ? "USDC" : 6,
    );
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ token: USDC })] });
    apiMock.charges.mockResolvedValue({ charges: [] });

    render(<AccountPage />);

    const button = (await screen.findByRole("button", {
      name: "Export my payments as CSV",
    })) as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);

    expect(await screen.findByText(/No payments to export yet/)).toBeTruthy();
    expect(downloads).toHaveLength(0);
  });

  it("discards a load that finishes after the wallet switched accounts", async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    const first = new Promise<unknown>((resolve) => {
      resolveFirst = resolve;
    });
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    apiMock.mandatesOf.mockImplementation((subscriber: string) =>
      subscriber === SUBSCRIBER
        ? first
        : Promise.resolve({ mandates: [mandate({ id: 99, subscriber: OTHER })] }),
    );

    const { rerender } = render(<AccountPage />);

    // The second account's load starts before the first one's reads resolve.
    wallet.address = OTHER;
    rerender(<AccountPage />);
    expect(await screen.findByText("Mandate #99")).toBeTruthy();

    await act(async () => {
      resolveFirst({ mandates: [mandate({ id: 7 })] });
    });

    // The stale result must not replace the new account's mandates.
    expect(screen.queryByText("Mandate #7")).toBeNull();
    expect(screen.getByText("Mandate #99")).toBeTruthy();
  });
});

describe("AccountPage charge reminders (#174)", () => {
  it("never asks for notification permission on page load", async () => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    class FakeNotification {
      static permission: NotificationPermission = "default";
      static requestPermission = requestPermission;
    }
    Object.defineProperty(globalThis, "Notification", {
      configurable: true,
      writable: true,
      value: FakeNotification,
    });
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ next_charge: Math.floor(Date.now() / 1000) + 86_400 })],
    });

    render(<AccountPage />);
    await screen.findByText("Mandate #7");

    expect(requestPermission).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Remind me" })).toBeTruthy();
  });

  it("asks only on the opt-in click and stores the preference per address", async () => {
    const requestPermission = vi.fn().mockResolvedValue("granted");
    class FakeNotification {
      static permission: NotificationPermission = "default";
      static requestPermission = requestPermission;
    }
    Object.defineProperty(globalThis, "Notification", {
      configurable: true,
      writable: true,
      value: FakeNotification,
    });
    window.localStorage.clear();
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ next_charge: Math.floor(Date.now() / 1000) + 86_400 })],
    });

    render(<AccountPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Remind me" }));

    await waitFor(() => expect(requestPermission).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("button", { name: "Reminder on" })).toBeTruthy();
    expect(
      JSON.parse(window.localStorage.getItem(`payflow.reminders.${SUBSCRIBER}`) ?? "{}"),
    ).toEqual({ "7": true });
  });

  it("does not offer a reminder on an ended mandate", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ status: "Cancelled" })] });

    render(<AccountPage />);
    await screen.findByText("Mandate #7");

    expect(screen.queryByRole("button", { name: "Remind me" })).toBeNull();
  });
});

describe("AccountPage vault split, grouped subscriptions and receipts (#298, #297, #296)", () => {
  beforeEach(() => {
    payflowMock.vaultBalance.mockResolvedValue(50_000_000n); // 5 XLM
    apiMock.vaultHistory.mockResolvedValue({ events: [] });
    apiMock.charges.mockResolvedValue({ charges: [] });
  });

  it("splits the vault into committed and freely withdrawable amounts", async () => {
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ id: 7 }), mandate({ id: 8 })],
    });

    render(<AccountPage />);
    await screen.findByText("Mandate #7");

    // Two active mandates at 1 XLM each leave 3 of the 5 XLM free.
    expect(
      screen.getByText("Committed to subscriptions").parentElement?.textContent,
    ).toContain("2 XLM");
    expect(
      screen.getByText("Freely withdrawable").parentElement?.textContent,
    ).toContain("3 XLM");
  });

  it("reports a shortfall when commitments exceed the balance", async () => {
    payflowMock.vaultBalance.mockResolvedValue(1_000_000n); // 0.1 XLM
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ id: 7 }), mandate({ id: 8 })],
    });

    render(<AccountPage />);
    await screen.findByText("Mandate #7");

    const free = screen.getByText("Freely withdrawable").parentElement;
    expect(free?.textContent).toContain("0 XLM");
    expect(
      screen.getByText("Committed to subscriptions").parentElement?.textContent,
    ).toContain("Short of the next charges by 1.9 XLM");
  });

  it("sections the subscription list into active, paused and ended", async () => {
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [
        mandate({ id: 1, status: "Active" }),
        mandate({ id: 2, status: "Paused" }),
        mandate({ id: 3, status: "Cancelled" }),
        mandate({ id: 4, status: "Completed" }),
      ],
    });

    render(<AccountPage />);
    await screen.findByText("Mandate #1");

    const active = screen.getByRole("region", { name: /Active subscriptions/ });
    expect(within(active).getByText("Mandate #1")).toBeTruthy();
    expect(within(active).queryByText("Mandate #2")).toBeNull();

    const paused = screen.getByRole("region", { name: /Paused subscriptions/ });
    expect(within(paused).getByText("Mandate #2")).toBeTruthy();

    const ended = screen.getByRole("region", { name: /Ended subscriptions/ });
    expect(within(ended).getByText("Mandate #3")).toBeTruthy();
    expect(within(ended).getByText("Mandate #4")).toBeTruthy();
  });

  it("omits a section heading when that status has no subscriptions", async () => {
    apiMock.mandatesOf.mockResolvedValue({
      mandates: [mandate({ id: 1, status: "Active" })],
    });

    render(<AccountPage />);
    await screen.findByText("Mandate #1");

    expect(screen.queryByRole("region", { name: /Paused subscriptions/ })).toBeNull();
    expect(screen.queryByRole("region", { name: /Ended subscriptions/ })).toBeNull();
  });

  it("lists past charges with a receipt link and downloads the receipt", async () => {
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ id: 7 })] });
    apiMock.charges.mockResolvedValue({
      charges: [
        {
          tx_hash: "aa11",
          mandate_id: 7,
          amount: "10000000",
          fee: "100000",
          charges_made: 1,
          ledger: 100,
        },
      ],
    });
    payflowMock.server.getTransaction.mockResolvedValue({ createdAt: 1767225600 });

    render(<AccountPage />);

    const view = await screen.findByRole("link", {
      name: /Receipt for charge aa11 on subscription #7/,
    });
    expect(view.getAttribute("href")).toBe("/receipt?tx=aa11&mandate=7");

    fireEvent.click(
      screen.getByRole("button", {
        name: /Download Receipt for charge aa11 on subscription #7/,
      }),
    );

    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0]!.name).toBe("payflow-receipt-7-aa11.html");
    const html = await downloads[0]!.blob.text();
    expect(html).toContain("1 XLM");
    expect(html).toContain("0.01 XLM");
    expect(html).toContain("aa11");
    expect(html).toContain("1 Jan 2026");
  });

  it("shows an empty payment history instead of an empty table", async () => {
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate({ id: 7 })] });

    render(<AccountPage />);

    expect(await screen.findByText("No charges yet")).toBeTruthy();
    expect(
      screen.queryByRole("region", { name: "Payment history table" }),
    ).toBeNull();
  });

  it("explains that receipts need the indexer in contract-only mode", async () => {
    apiMock.mandatesOf.mockResolvedValue(null);
    chainMock.chainMandatesOf.mockResolvedValue([mandate()]);

    render(<AccountPage />);
    await screen.findByText("Mandate #7");

    expect(
      await screen.findByText(/Payment history requires the payflow indexer/),
    ).toBeTruthy();
    expect(apiMock.charges).not.toHaveBeenCalled();
  });

  it("shows the payment history error, keeps the rest of the page, and retries", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: [mandate()] });
    apiMock.charges
      .mockRejectedValueOnce(new Error("indexer 503: unavailable"))
      .mockResolvedValueOnce({ charges: [] });

    render(<AccountPage />);

    // The failed API call is surfaced as an error, not as "no charges yet".
    expect(await screen.findByText("indexer 503: unavailable")).toBeTruthy();
    expect(screen.queryByText("No charges yet")).toBeNull();
    // A failed history read must not take out the subscription list.
    expect(screen.getByText("Mandate #7")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("No charges yet")).toBeTruthy();
    expect(screen.queryByText("indexer 503: unavailable")).toBeNull();
  });
});

describe("AccountPage subscriptions by merchant (#198)", () => {
  it("groups subscriptions under merchant headings with totals in contract-only mode", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue(null);
    chainMock.chainMandatesOf.mockResolvedValue([
      mandate({ id: 1, status: "Active", merchant: MERCHANT, amount: "10000000" }),
      mandate({ id: 2, status: "Active", merchant: MERCHANT, amount: "20000000" }),
      mandate({ id: 3, status: "Active", merchant: OTHER, amount: "50000000" }),
      mandate({ id: 4, status: "Active", merchant: OTHER, amount: "50000000" }),
    ]);

    render(<AccountPage />);
    await screen.findByText("Mandate #1");

    const active = screen
      .getByRole("heading", { level: 3, name: /Active/ })
      .closest("section")!;
    const headings = within(active).getAllByRole("heading", { level: 4 });
    expect(headings).toHaveLength(2);
    expect(headings[0]!.textContent).toContain("2");
    expect(headings[1]!.textContent).toContain("2");
    // Per-merchant totals: 1 + 2 XLM for the first merchant, 5 + 5 XLM for the second.
    expect(within(active).getByLabelText("3 XLM")).toBeTruthy();
    expect(within(active).getByLabelText("10 XLM")).toBeTruthy();
  });
});

describe("AccountPage subscription filters and sorting (#199)", () => {
  function threeMandates() {
    return [
      mandate({ id: 1, status: "Active", amount: "30000000", next_charge: 300, merchant: MERCHANT }),
      mandate({ id: 2, status: "Active", amount: "10000000", next_charge: 100, merchant: MERCHANT }),
      mandate({ id: 3, status: "Paused", amount: "20000000", next_charge: 0, merchant: MERCHANT }),
    ];
  }

  it("sorts by next charge and amount and filters by status, keeping choices in the URL", async () => {
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: threeMandates() });
    window.history.replaceState(null, "", `/account/?address=${SUBSCRIBER}`);

    render(<AccountPage />);
    await screen.findByText("Mandate #1");

    const active = () =>
      screen
        .getByRole("heading", { level: 3, name: /Active/ })
        .closest("section")!;
    const activeOrder = () =>
      within(active()).getAllByText(/^Mandate #/).map((node) => node.textContent);
    // Soonest next charge first: #2 (100) before #1 (300).
    expect(activeOrder()).toEqual(["Mandate #2", "Mandate #1"]);

    const replaceSpy = vi.spyOn(window.history, "replaceState");
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "amount" } });
    // Largest amount first: #1 (3 XLM) before #2 (1 XLM).
    expect(activeOrder()).toEqual(["Mandate #1", "Mandate #2"]);
    const sortedUrl = new URL(replaceSpy.mock.calls.at(-1)![2] as string);
    expect(sortedUrl.searchParams.get("sort")).toBe("amount");
    expect(sortedUrl.searchParams.get("address")).toBe(SUBSCRIBER);

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "paused" } });
    expect(screen.getByText("Mandate #3")).toBeTruthy();
    expect(screen.queryByText("Mandate #1")).toBeNull();
    expect(screen.queryByText("Mandate #2")).toBeNull();
    const filteredUrl = new URL(replaceSpy.mock.calls.at(-1)![2] as string);
    expect(filteredUrl.searchParams.get("status")).toBe("paused");
    expect(filteredUrl.searchParams.get("sort")).toBe("amount");
    expect(filteredUrl.searchParams.get("address")).toBe(SUBSCRIBER);
  });

  it("applies status and sort from the URL on load with keyboard-accessible controls", async () => {
    navigation.searchParams = new URLSearchParams("status=paused&sort=amount");
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: threeMandates() });

    render(<AccountPage />);
    await screen.findByText("Mandate #3");

    const status = screen.getByLabelText("Status") as HTMLSelectElement;
    const sort = screen.getByLabelText("Sort by") as HTMLSelectElement;
    expect(status.tagName).toBe("SELECT");
    expect(sort.tagName).toBe("SELECT");
    expect(status.value).toBe("paused");
    expect(sort.value).toBe("amount");
    expect(screen.queryByText("Mandate #1")).toBeNull();
    expect(screen.queryByText("Mandate #2")).toBeNull();
  });

  it("shows an empty filtered state with a way back to all statuses", async () => {
    navigation.searchParams = new URLSearchParams("status=ended");
    payflowMock.vaultBalance.mockResolvedValue(0n);
    apiMock.mandatesOf.mockResolvedValue({ mandates: threeMandates() });

    render(<AccountPage />);
    expect(await screen.findByText("No subscriptions match these filters")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Show all statuses" }));
    expect(await screen.findByText("Mandate #1")).toBeTruthy();
  });
});
