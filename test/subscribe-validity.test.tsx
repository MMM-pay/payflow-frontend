// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import SubscribePage from "@/app/subscribe/page";
import type { ApiPlan } from "@/lib/api";
import { SIGNATURE_CANCELLED_MESSAGE } from "@/lib/signature-error";

/**
 * Subscribe form guards and follow-up states:
 * - #271 the Subscribe button stays disabled with linked reasons until the
 *   wallet, network, plan and charge limit are all valid;
 * - #268 the recap lists the mandate terms before a signature;
 * - #269 a completed subscription offers a copyable plain-text summary;
 * - #270 a rejected wallet prompt is a non-error notice with an obvious retry.
 */

const MERCHANT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";
const SUBSCRIBER = "GAP6QFLXQD73URCC3EXU2WOQHIAREPCGMSIMKF5PFLLI5TR6HTMNDTIE";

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

const apiMock = vi.hoisted(() => ({ plans: vi.fn(), planStats: vi.fn() }));
const chainMock = vi.hoisted(() => ({ chainPlans: vi.fn() }));
const payflowMock = vi.hoisted(() => ({
  subscribe: vi.fn(),
  vaultBalance: vi.fn(),
  feeBps: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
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
vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chain")>()),
  chainPlans: chainMock.chainPlans,
}));
vi.mock("@/lib/token", () => ({
  metaFor: () => ({ symbol: "XLM", decimals: 7 }),
  useTokenMetas: () => new Map(),
}));
vi.mock("@/lib/toml", () => ({
  useOrgName: () => "Acme Payments",
  useOrgMeta: () => ({ name: "Acme Payments", url: null, urlText: null }),
}));
vi.mock("@/lib/lazy-payflow", () => ({ payflow: payflowMock }));

function plan(overrides: Partial<ApiPlan> = {}): ApiPlan {
  return {
    id: 1,
    merchant: MERCHANT,
    name: "Pro Monthly",
    token: "",
    amount: "50000000",
    period: 2_592_000,
    active: 1,
    ledger: 0,
    ...overrides,
  };
}

async function firstCard() {
  const heading = await screen.findByRole("heading", {
    level: 2,
    name: "Pro Monthly",
  });
  return heading.closest("section") as HTMLElement;
}

let clipboardDescriptor: PropertyDescriptor | undefined;
let execCommandDescriptor: PropertyDescriptor | undefined;

function installClipboard(writeText: (text: string) => Promise<void>) {
  clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
}

function restoreClipboard() {
  if (clipboardDescriptor) {
    Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
  clipboardDescriptor = undefined;
  if (execCommandDescriptor) {
    Object.defineProperty(document, "execCommand", execCommandDescriptor);
  } else {
    Reflect.deleteProperty(document, "execCommand");
  }
  execCommandDescriptor = undefined;
}

async function openConfirmation(card: HTMLElement) {
  fireEvent.click(within(card).getByRole("button", { name: /^subscribe$/i }));
  const dialog = await screen.findByRole("dialog", {
    name: /subscribe to pro monthly\?/i,
  });
  await waitFor(() => expect(within(dialog).getByText("(1%)")).toBeTruthy());
  return dialog;
}

beforeEach(() => {
  vi.clearAllMocks();
  wallet.address = SUBSCRIBER;
  wallet.networkMismatch = false;
  apiMock.plans.mockResolvedValue({ plans: [plan()] });
  apiMock.planStats.mockResolvedValue(null);
  payflowMock.vaultBalance.mockResolvedValue(50_000_000n);
  payflowMock.feeBps.mockResolvedValue(100);
  payflowMock.subscribe.mockResolvedValue("b".repeat(64));
});

afterEach(() => {
  cleanup();
  restoreClipboard();
});

describe("subscribe button validity (#271)", () => {
  it("disables Subscribe and links the reason while the charge limit is invalid", async () => {
    render(<SubscribePage />);
    const card = await firstCard();
    const input = within(card).getByLabelText(/charge limit/i);
    fireEvent.change(input, { target: { value: "2.5" } });

    const button = within(card).getByRole("button", {
      name: /^subscribe$/i,
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-describedby")).toContain("limit-error-1");
    expect(within(card).getByRole("alert").textContent).toMatch(
      /whole number/i,
    );

    fireEvent.click(button);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("disables Subscribe with visible reasons without a wallet, on a wrong network, or for an unavailable plan", async () => {
    wallet.address = null;
    render(<SubscribePage />);
    let card = await firstCard();
    let button = within(card).getByRole("button", {
      name: /^connect wallet$/i,
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(card.textContent).toContain("Connect a wallet first.");
    expect(button.getAttribute("aria-describedby")).toContain(
      "subscribe-wallet-1",
    );
    cleanup();

    wallet.address = SUBSCRIBER;
    wallet.networkMismatch = true;
    render(<SubscribePage />);
    card = await firstCard();
    button = within(card).getByRole("button", {
      name: /^wrong network$/i,
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(card.textContent).toContain(
      "Switch your wallet to the correct network first.",
    );
    expect(button.getAttribute("aria-describedby")).toContain(
      "subscribe-network-1",
    );
    cleanup();

    wallet.networkMismatch = false;
    apiMock.plans.mockResolvedValue({ plans: [plan({ available_until: 1 })] });
    render(<SubscribePage />);
    card = await firstCard();
    button = within(card).getByRole("button", {
      name: /^subscribe$/i,
    }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-describedby")).toContain("availability-1");
    expect(card.textContent).toMatch(/closed to new subscriptions/i);
  });
});

describe("subscribe recap and summary (#268, #269)", () => {
  it("shows the terms before signing and offers a copyable plain-text summary after success", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    installClipboard(writeText);
    render(<SubscribePage />);
    const card = await firstCard();
    fireEvent.change(within(card).getByLabelText(/charge limit/i), {
      target: { value: "3" },
    });

    const dialog = await openConfirmation(card);
    const inside = within(dialog);
    expect(inside.getByLabelText("5 XLM")).toBeTruthy();
    expect(inside.getByText("per month")).toBeTruthy();
    expect(inside.getByLabelText("0.05 XLM")).toBeTruthy();
    expect(inside.getByText("Total authorised")).toBeTruthy();
    expect(inside.getByText("15 XLM")).toBeTruthy();
    expect(inside.getByText(/Cancel any time from your account page/)).toBeTruthy();

    fireEvent.click(inside.getByRole("button", { name: "Confirm and sign" }));
    expect(await screen.findByText("Subscribed. Transaction")).toBeTruthy();
    expect(
      await screen.findByRole("heading", { level: 3, name: "Subscription summary" }),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: "Copy mandate summary" }),
    );

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = writeText.mock.calls[0]?.[0] as string;
    expect(copied).toContain("Pro Monthly — subscription mandate");
    expect(copied).toContain("Price: 5 XLM");
    expect(copied).toContain("Billing period: per month");
    expect(copied).toContain("Protocol fee: 0.05 XLM (1%)");
    expect(copied).toContain("Charge limit: 3 charges, then the mandate completes.");
    expect(copied).toContain("Total authorised: 15 XLM");
    expect(copied).toContain("Cancellation: Cancel any time from your account page");
    expect(copied).toContain(`Transaction: ${"b".repeat(64)}`);
    expect(await screen.findByText("Summary copied to clipboard")).toBeTruthy();
  });

  it("shows an error state when the summary cannot be copied", async () => {
    installClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    execCommandDescriptor = Object.getOwnPropertyDescriptor(
      document,
      "execCommand",
    );
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: () => false,
    });

    render(<SubscribePage />);
    const card = await firstCard();
    const dialog = await openConfirmation(card);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirm and sign" }),
    );
    await screen.findByRole("heading", { level: 3, name: "Subscription summary" });

    fireEvent.click(
      screen.getByRole("button", { name: "Copy mandate summary" }),
    );
    expect(await screen.findByText("Could not copy the summary")).toBeTruthy();
  });
});

describe("wallet rejection retry (#270)", () => {
  it("shows a non-error notice with an obvious retry that succeeds", async () => {
    payflowMock.subscribe
      .mockRejectedValueOnce(new Error(SIGNATURE_CANCELLED_MESSAGE))
      .mockResolvedValue("c".repeat(64));
    render(<SubscribePage />);
    const card = await firstCard();
    const dialog = await openConfirmation(card);
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Confirm and sign" }),
    );

    expect(
      await screen.findByText("You cancelled the signature. Nothing was sent."),
    ).toBeTruthy();
    // A declined prompt is informational, not an error alert.
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(payflowMock.subscribe).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Subscribed. Transaction")).toBeTruthy();
  });
});
