// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MandatePlanChangeModal } from "@/components/MandatePlanChangeModal";
import { I18nProvider } from "@/i18n/provider";
import type { ApiMandate, ApiPlan } from "@/lib/api";
import { config } from "@/lib/config";

const apiMock = vi.hoisted(() => ({ plans: vi.fn() }));
const chainMock = vi.hoisted(() => ({ chainPlansOf: vi.fn() }));

vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/chain", () => ({ chainPlansOf: chainMock.chainPlansOf }));

const TOKEN = config.contracts.token;
const NOW = 1_700_000_000;
const DAY = 86_400;
const METAS = new Map([[TOKEN, { symbol: "XLM", decimals: 7 }]]);

function mandate(overrides: Partial<ApiMandate> = {}): ApiMandate {
  return {
    id: 7,
    subscriber: "GSUBSCRIBER",
    merchant: "GMERCHANT",
    plan_id: 1,
    amount: "10000000", // 1 XLM
    period: 30 * DAY,
    next_charge: NOW + 15 * DAY,
    last_charge: NOW - 15 * DAY,
    charges_made: 1,
    max_charges: 0,
    fee_bps: 100,
    status: "Active",
    token: TOKEN,
    ...overrides,
  };
}

function plan(id: number, amount: string, overrides: Partial<ApiPlan> = {}): ApiPlan {
  return {
    id,
    merchant: "GMERCHANT",
    name: `Plan ${id}`,
    token: TOKEN,
    amount,
    period: 30 * DAY,
    active: 1,
    ledger: 1,
    ...overrides,
  };
}

function renderModal(props: Partial<React.ComponentProps<typeof MandatePlanChangeModal>> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <I18nProvider>
      <MandatePlanChangeModal
        mandate={mandate()}
        metas={METAS}
        busy={false}
        onConfirm={onConfirm}
        onCancel={onCancel}
        {...props}
      />
    </I18nProvider>,
  );
  return { onConfirm, onCancel };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW * 1000);
  apiMock.plans.mockReset();
  chainMock.chainPlansOf.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("MandatePlanChangeModal (#509)", () => {
  it("offers only other active plans of the same merchant and token", async () => {
    apiMock.plans.mockResolvedValue({
      plans: [
        plan(1, "10000000"), // the current plan
        plan(2, "30000000"),
        plan(3, "5000000", { active: 0 }),
        plan(4, "5000000", { token: "COTHERTOKEN" }),
        plan(5, "5000000", { merchant: "GSOMEONEELSE" }),
      ],
    });
    renderModal();

    const select = await screen.findByLabelText("Select new plan");
    const options = within(select).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Choose a plan…", expect.stringContaining("Plan 2")]);
  });

  it("previews the prorated charge and the next scheduled charge, then confirms the chosen plan", async () => {
    apiMock.plans.mockResolvedValue({ plans: [plan(2, "30000000")] });
    const { onConfirm } = renderModal();

    const confirm = await screen.findByRole("button", { name: "Confirm change plan" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(await screen.findByLabelText("Select new plan"), { target: { value: "2" } });
    // 2 XLM difference over half a cycle = 1 XLM now; 3 XLM from the next charge.
    const now = screen.getByText("Prorated charge now").parentElement!;
    expect(now.textContent).toContain("1");
    const next = screen.getByText("Next scheduled charge").parentElement!;
    expect(next.textContent).toContain("3");

    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith(2);
  });

  it("explains that a downgrade charges nothing now", async () => {
    apiMock.plans.mockResolvedValue({ plans: [plan(2, "5000000")] });
    renderModal();
    fireEvent.change(await screen.findByLabelText("Select new plan"), { target: { value: "2" } });
    expect(screen.getByText(/Nothing is charged or refunded now/)).toBeTruthy();
  });

  it("says so when the merchant has no other plan, and cannot confirm", async () => {
    apiMock.plans.mockResolvedValue({ plans: [plan(1, "10000000")] });
    renderModal();
    expect(await screen.findByText("No other active plans available from this merchant.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Confirm change plan" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("reads the contract when the indexer is not configured", async () => {
    apiMock.plans.mockResolvedValue(null);
    chainMock.chainPlansOf.mockResolvedValue([plan(2, "30000000")]);
    renderModal();
    await waitFor(() => expect(screen.getByLabelText("Select new plan")).toBeTruthy());
    expect(chainMock.chainPlansOf).toHaveBeenCalledWith(config.readSource, "GMERCHANT");
  });

  it("shows a load failure inline", async () => {
    apiMock.plans.mockRejectedValue(new Error("indexer down"));
    renderModal();
    expect(await screen.findByText("indexer down")).toBeTruthy();
  });
});
