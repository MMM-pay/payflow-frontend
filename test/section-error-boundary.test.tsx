// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { SectionErrorBoundary } from "@/components/SectionErrorBoundary";
import { I18nProvider } from "@/i18n/provider";

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
  cleanup();
});

function renderWithI18n(ui: React.ReactElement) {
  return render(<I18nProvider>{ui}</I18nProvider>);
}

describe("SectionErrorBoundary", () => {
  function Bomb({ fail }: { fail: boolean }) {
    if (fail) throw new Error("section boom");
    return <div>Section recovered</div>;
  }

  function Harness() {
    const [fail, setFail] = useState(true);
    return (
      <SectionErrorBoundary onRetry={() => setFail(false)}>
        <Bomb fail={fail} />
      </SectionErrorBoundary>
    );
  }

  it("catches section render errors and displays retry widget, logging component stack", () => {
    renderWithI18n(<Harness />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText("section boom")).toBeTruthy();
    expect(consoleError).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Section recovered")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
