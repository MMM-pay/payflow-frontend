// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { Breadcrumbs } from "@/components/ui";
import { TransactionProgress } from "@/components/TransactionProgress";
import { I18nProvider } from "@/i18n/provider";
import { useTransactionProgress } from "@/lib/useTransactionProgress";

afterEach(cleanup);

function renderWithI18n(ui: React.ReactElement) {
  return render(<I18nProvider>{ui}</I18nProvider>);
}

describe("TransactionProgress", () => {
  it("renders nothing until a transaction starts", () => {
    const { container } = renderWithI18n(<TransactionProgress />);
    expect(container.textContent).toBe("");
  });

  it("lists the five steps, marking earlier ones complete and the current one", () => {
    renderWithI18n(<TransactionProgress step={3} />);
    for (const label of [
      "Building transaction",
      "Awaiting wallet signature",
      "Submitting to network",
      "Waiting for confirmation",
      "Done",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    // Steps 1 and 2 are done, so they show a check instead of their number.
    expect(screen.getAllByText("✓")).toHaveLength(2);
    expect(screen.getByText("3")).toBeTruthy();
  });

  it("shows an error inline on the failing step", () => {
    renderWithI18n(<TransactionProgress step={2} stepError="User declined" />);
    expect(screen.getByRole("alert").textContent).toBe("User declined");
  });
});

describe("Breadcrumbs", () => {
  it("links every crumb except the current page", () => {
    renderWithI18n(
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Account", href: "/account" }, { label: "Mandate #7" }]} />,
    );
    expect(screen.getByRole("navigation", { name: "Breadcrumbs" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: "Account" }).getAttribute("href")).toBe("/account");
    expect(screen.queryByRole("link", { name: "Mandate #7" })).toBeNull();
    expect(screen.getByText("Mandate #7").getAttribute("aria-current")).toBe("page");
  });
});

describe("useTransactionProgress", () => {
  it("moves through the steps the wallet and the write actually reach", async () => {
    const { result } = renderHook(() => useTransactionProgress());
    expect(result.current.step).toBeUndefined();

    act(() => result.current.start());
    expect(result.current.step).toBe(1);

    let resolveSign!: (xdr: string) => void;
    const signer = result.current.trackSigner(
      () => new Promise<string>((resolve) => (resolveSign = resolve)),
    );
    let signed!: Promise<string>;
    act(() => {
      signed = signer("xdr", "Subscribe");
    });
    expect(result.current.step).toBe(2);

    await act(async () => {
      resolveSign("signed-xdr");
      await signed;
    });
    expect(await signed).toBe("signed-xdr");
    expect(result.current.step).toBe(3);

    act(() => result.current.succeed());
    expect(result.current.step).toBe(5);
    expect(result.current.stepError).toBeNull();
  });

  it("keeps the failing step and records the error, and start clears it", () => {
    const { result } = renderHook(() => useTransactionProgress());
    act(() => result.current.start());
    act(() => result.current.fail("RPC unavailable"));
    expect(result.current.step).toBe(1);
    expect(result.current.stepError).toBe("RPC unavailable");

    act(() => result.current.start());
    expect(result.current.stepError).toBeNull();

    act(() => result.current.reset());
    expect(result.current.step).toBeUndefined();
  });
});
