// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { VaultWithdrawPanel } from "@/components/VaultWithdrawPanel";
import { I18nProvider } from "@/i18n/provider";

type PanelProps = Parameters<typeof VaultWithdrawPanel>[0];

const base: PanelProps = {
  balance: 1000n,
  commitment: { committed: 200n, free: 800n, shortfall: 0n, activeCount: 1 },
  vaultMeta: { symbol: "XLM", decimals: 7 },
  nativeBalance: 5000n,
  busy: null,
  networkMismatch: false,
  onDeposit: async () => {},
  onWithdraw: async () => {},
};

function view(overrides: Partial<PanelProps> = {}) {
  return render(
    <I18nProvider>
      <VaultWithdrawPanel {...base} {...overrides} />
    </I18nProvider>,
  );
}

describe("VaultWithdrawPanel", () => {
  it("withdraws the typed amount", async () => {
    const onWithdraw = vi.fn().mockResolvedValue(undefined);
    view({ onWithdraw });
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: "0.00001" } });
    fireEvent.click(screen.getAllByRole("button", { name: /^Withdraw$/ })[0]!);
    await waitFor(() => expect(onWithdraw).toHaveBeenCalledWith("0.00001"));
  });

  it("Max free fills only the freely withdrawable part of the vault", () => {
    view();
    fireEvent.click(screen.getAllByRole("button", { name: /Fill the amount with the freely withdrawable balance/ })[0]!);
    expect(Number((screen.getByLabelText(/Amount/) as HTMLInputElement).value)).toBe(0.00008);
  });

  it("refuses to withdraw more than the vault holds", () => {
    view();
    fireEvent.change(screen.getByLabelText(/Amount/), { target: { value: "1" } });
    expect((screen.getAllByRole("button", { name: /^Withdraw$/ })[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps withdrawing disabled while the balance is loading", () => {
    view({ balance: null, commitment: null });
    expect((screen.getAllByRole("button", { name: /^Withdraw$/ })[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it("disables withdrawing while another action is busy", () => {
    view({ busy: "deposit" });
    expect((screen.getAllByRole("button", { name: /^Withdraw$/ })[0] as HTMLButtonElement).disabled).toBe(true);
  });
});