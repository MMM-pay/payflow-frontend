// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { CancelSubscriptionDialog } from "@/components/CancelSubscriptionDialog";
import { I18nProvider } from "@/i18n/provider";

afterEach(cleanup);

describe("CancelSubscriptionDialog", () => {
  it("explains immediate cancellation and fund retention", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <I18nProvider>
        <CancelSubscriptionDialog
          open={true}
          onCancel={onCancel}
          onConfirm={onConfirm}
          subscriptionName="Pro Monthly"
        />
      </I18nProvider>
    );

    expect(screen.getByText("Cancel subscription to Pro Monthly?")).toBeTruthy();
    expect(screen.getByText(/takes effect immediately/i)).toBeTruthy();
    expect(screen.getByText(/unspent vault funds remain yours/i)).toBeTruthy();
    expect(screen.getByText("Confirm cancellation")).toBeTruthy();
    expect(screen.getByText("Keep subscription")).toBeTruthy();
  });

  it("handles busy and error states", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();

    render(
      <I18nProvider>
        <CancelSubscriptionDialog
          open={true}
          onCancel={onCancel}
          onConfirm={onConfirm}
          busy={true}
          error="Failed to sign transaction"
        />
      </I18nProvider>
    );

    expect(screen.getByText("Failed to sign transaction")).toBeTruthy();
    expect(screen.getByText("Cancelling…")).toBeTruthy();
  });
});
