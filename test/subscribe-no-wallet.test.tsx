// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import SubscribePage from "@/app/subscribe/page";
import type { ApiPlan } from "@/lib/api";

/**
 * Issue #540: clicking Subscribe without a connected wallet shows a clear
 * error message and the "Connect wallet" button so the user knows how to
 * proceed.
 */

const MERCHANT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";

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

const apiMock = vi.hoisted(() => ({ plans: vi.fn(), planStats: vi.fn() }));
const chainMock = vi.hoisted(() => ({ chainPlans: vi.fn() }));
const payflowMock = vi.hoisted(() => ({ subscribe: vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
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
vi.mock("@/lib/payflow", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/payflow")>()),
  payflow: payflowMock,
}));

function plan(overrides: Partial<ApiPlan> = {}): ApiPlan {
  return {
    id: 1,
    merchant: MERCHANT,
    name: "Pro Monthly",
    token: "",
    amount: "10000000",
    period: 2_592_000,
    active: 1,
    ledger: 0,
    ...overrides,
  };
}

beforeEach(() => {
  search = "";
  wallet.address = null;
  wallet.networkMismatch = false;
  apiMock.plans.mockReset();
  chainMock.chainPlans.mockReset();
  payflowMock.subscribe.mockReset();
  apiMock.plans.mockResolvedValue({ plans: [plan()] });
});

afterEach(cleanup);

describe("Subscribe without a connected wallet", () => {
  it("shows Connect wallet button when no wallet is connected", async () => {
    render(<SubscribePage />);

    await screen.findByText("Pro Monthly");

    // The subscribe button shows "Connect wallet" when no wallet is connected
    const connectButtons = screen.getAllByRole("button", { name: /connect wallet/i });
    expect(connectButtons.length).toBeGreaterThan(0);
  });

  it("shows an error and the Connect wallet button when clicking Subscribe without a wallet", async () => {
    render(<SubscribePage />);

    await screen.findByText("Pro Monthly");

    // The submit guard (#271) states the reason up front and keeps the button
    // disabled, rather than letting the click fail and reporting it after.
    const connectButton = screen.getAllByRole("button", { name: /connect wallet/i })[0]! as HTMLButtonElement;
    expect(connectButton.disabled).toBe(true);
    expect(document.body.textContent).toMatch(/connect a wallet first/i);

    // The Connect wallet button is still the call to action.
    expect(screen.getAllByRole("button", { name: /connect wallet/i }).length).toBeGreaterThan(0);
  });

  it("does not call payflow.subscribe when no wallet is connected", async () => {
    render(<SubscribePage />);

    await screen.findByText("Pro Monthly");

    const connectButton = screen.getAllByRole("button", { name: /connect wallet/i })[0]!;
    fireEvent.click(connectButton);

    // subscribe should never have been called
    expect(payflowMock.subscribe).not.toHaveBeenCalled();
  });
});
