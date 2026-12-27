// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LowBalanceWarning } from "@/components/LowBalanceWarning";
import { I18nProvider } from "@/i18n/provider";

const XLM_META = { symbol: "XLM", decimals: 7 };

afterEach(cleanup);

describe("LowBalanceWarning", () => {
  it("renders nothing when balances are sufficient", () => {
    render(
      <I18nProvider>
        <LowBalanceWarning
          vaultBalance={20000000n}
          nextChargeAmount={10000000n}
          meta={XLM_META}
        />
      </I18nProvider>,
    );

    expect(screen.getByText("Vault balance covers the next due charge.")).toBeTruthy();
  });

  it("shows warning when vault balance is lower than the next charge", () => {
    const onDeposit = vi.fn();
    render(
      <I18nProvider>
        <LowBalanceWarning
          vaultBalance={5000000n}
          nextChargeAmount={10000000n}
          meta={XLM_META}
          onDepositClick={onDeposit}
        />
      </I18nProvider>,
    );

    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByText("Low vault balance warning")).toBeTruthy();
    
    const btn = screen.getByRole("button", { name: "Add vault funds" });
    fireEvent.click(btn);
    expect(onDeposit).toHaveBeenCalled();
  });

  it("renders loading state correctly", () => {
    render(
      <I18nProvider>
        <LowBalanceWarning
          vaultBalance={null}
          nextChargeAmount={null}
          meta={XLM_META}
          loading={true}
        />
      </I18nProvider>,
    );

    expect(screen.getByText("Checking vault balance for upcoming charges…")).toBeTruthy();
  });

  it("renders error state correctly", () => {
    render(
      <I18nProvider>
        <LowBalanceWarning
          vaultBalance={null}
          nextChargeAmount={null}
          meta={XLM_META}
          error="RPC failure"
        />
      </I18nProvider>,
    );

    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText(/Could not verify vault balance for next charge: RPC failure/)).toBeTruthy();
  });
});
