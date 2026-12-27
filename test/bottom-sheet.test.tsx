// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BottomSheet } from "@/components/BottomSheet";
import { I18nProvider } from "@/i18n/provider";

describe("BottomSheet", () => {
  it("renders when open and displays title and children", () => {
    render(
      <I18nProvider>
        <BottomSheet open={true} onClose={() => {}} title="Test Sheet">
          <p>Sheet content</p>
        </BottomSheet>
      </I18nProvider>,
    );
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(screen.getByText("Test Sheet")).toBeDefined();
    expect(screen.getByText("Sheet content")).toBeDefined();
  });

  it("calls onClose when Escape key is pressed", () => {
    const onClose = vi.fn();
    render(
      <I18nProvider>
        <BottomSheet open={true} onClose={onClose} title="Test Sheet">
          <p>Sheet content</p>
        </BottomSheet>
      </I18nProvider>,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
