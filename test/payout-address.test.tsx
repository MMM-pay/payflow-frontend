// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PayoutAddress } from "@/components/PayoutAddress";

const clipboard = vi.hoisted(() => ({ copy: vi.fn() }));
vi.mock("@/lib/clipboard", () => ({ copyToClipboard: clipboard.copy }));

const ACCOUNT = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("PayoutAddress", () => {
  it("shows the account with an explorer link, copy button and note", async () => {
    clipboard.copy.mockResolvedValue(true);
    render(<PayoutAddress value={ACCOUNT} note="Charges settle here" />);

    const link = screen.getByRole("link", { name: ACCOUNT });
    expect(link.getAttribute("href")).toBe(
      `https://stellar.expert/explorer/testnet/account/${ACCOUNT}`,
    );
    expect(screen.getByText("Charges settle here")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Copy address" }));
    await waitFor(() => expect(clipboard.copy).toHaveBeenCalledWith(ACCOUNT));
    expect(screen.getByRole("status").textContent).toContain("copied");
  });

  it("shows an unavailable state when no address is given", () => {
    render(<PayoutAddress value="  " />);
    expect(screen.getByRole("status").textContent).toBe("Payout address unavailable");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("does not build an explorer link for an invalid address", () => {
    render(<PayoutAddress value="not-an-address" />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: "Copy address" })).toBeTruthy();
  });
});
