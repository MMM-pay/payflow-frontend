// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AddressLink, MerchantAccount } from "@/components/ui";
import { I18nProvider } from "@/i18n/provider";

/**
 * Issue #191: URLs from stellar.toml are attacker-controlled. Only https
 * values become links; javascript:, data: and other schemes stay plain text.
 * Issue #193: every AddressLink has a decorative identicon hidden from AT.
 */

const ADDRESS = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";

const meta = vi.hoisted(() => ({
  current: { name: null as string | null, url: null as string | null, urlText: null as string | null },
}));

vi.mock("@/lib/toml", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/toml")>();
  return { ...actual, useOrgMeta: () => meta.current };
});

afterEach(() => {
  cleanup();
  meta.current = { name: null, url: null, urlText: null };
});

describe("MerchantAccount toml URL safety", () => {
  it("renders an https ORG_URL as an external link", () => {
    meta.current = {
      name: "Acme Payments",
      url: "https://acme.example.com/",
      urlText: "https://acme.example.com",
    };
    render(
      <I18nProvider>
        <MerchantAccount value={ADDRESS} />
      </I18nProvider>,
    );

    const link = screen.getByRole("link", { name: /https:\/\/acme\.example\.com/ });
    expect(link.getAttribute("href")).toBe("https://acme.example.com/");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("shows a javascript: or data: ORG_URL as plain text, never a link", () => {
    for (const unsafe of ["javascript:alert(1)", "data:text/html,<b>x</b>"]) {
      meta.current = { name: "Acme", url: null, urlText: unsafe };
      const { unmount } = render(
        <I18nProvider>
          <MerchantAccount value={ADDRESS} />
        </I18nProvider>,
      );

      expect(screen.getByText(unsafe)).toBeTruthy();
      const links = screen.getAllByRole("link");
      for (const link of links) {
        expect(link.getAttribute("href")?.startsWith("javascript:")).toBe(false);
        expect(link.getAttribute("href")?.startsWith("data:")).toBe(false);
      }
      unmount();
    }
  });
});

describe("AddressLink identicon", () => {
  it("renders a decorative identicon hidden from screen readers", () => {
    render(
      <I18nProvider>
        <AddressLink value={ADDRESS} />
      </I18nProvider>,
    );
    const svg = document.querySelector("svg[viewBox='0 0 5 5']");
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("focusable")).toBe("false");
    // The accessible link name is still the address text, not the icon.
    expect(screen.getByRole("link")).toBeTruthy();
  });
});
