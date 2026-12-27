// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CopyButton } from "@/components/CopyButton";
import { QrCode } from "@/components/QrCode";
import { Search } from "@/components/Search";
import { StatusBadge } from "@/components/StatusBadge";
import { ThemeToggle } from "@/components/ThemeToggle";

/**
 * Regression coverage for #321: informative images carry an accessible name,
 * decorative icons are hidden from assistive technology, and icon-only
 * controls have a meaningful accessible name.
 */

afterEach(cleanup);

function assertDecorativeIconsAreHidden(container: HTMLElement) {
  const icons = Array.from(container.querySelectorAll("svg"));
  expect(icons.length).toBeGreaterThan(0);
  for (const icon of icons) {
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.hasAttribute("tabindex")).toBe(false);
    expect(icon.getAttribute("focusable")).not.toBe("true");
  }
}

describe("accessible images and icons (#321)", () => {
  it("hides decorative icons and names icon-only controls", () => {
    const { container } = render(
      <>
        <Search value="coffee" onChange={() => {}} />
        <ThemeToggle />
        <CopyButton value="GABC" label="address" />
      </>,
    );

    assertDecorativeIconsAreHidden(container);
    expect(screen.getByRole("button", { name: "Clear search" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Colour theme/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy address" })).toBeTruthy();
  });

  it("gives an informative SVG an img role and accessible name", () => {
    const { container } = render(
      <QrCode
        data="https://payflow.example/plans/1"
        label="the link to the Pro Monthly plan"
      />,
    );

    const image = screen.getByRole("img", { name: "the link to the Pro Monthly plan" });
    expect(image.tagName.toLowerCase()).toBe("svg");
    expect(image.getAttribute("aria-hidden")).not.toBe("true");
    expect(image.hasAttribute("tabindex")).toBe(false);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
  });

  it("communicates status through text rather than a decorative icon", () => {
    render(<StatusBadge status="Cancelled" />);
    expect(screen.getByText("Cancelled")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });
});
