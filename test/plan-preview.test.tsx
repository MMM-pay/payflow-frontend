// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@/../test/utils";
import { PlanPreview } from "@/components/PlanPreview";

describe("PlanPreview", () => {
  it("renders plan details and supports mobile/desktop toggles", () => {
    render(
      <PlanPreview
        name="Test Pro Plan"
        amount="5000000"
        token=""
        period={2592000}
        trialDays="7"
        maxSubscribers="10"
      />
    );

    expect(screen.getByText("Live Preview")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mobile" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desktop" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Mobile" }));
    expect(screen.getByRole("button", { name: "Mobile" })).toBeTruthy();
  });
});
