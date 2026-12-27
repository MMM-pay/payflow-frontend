// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PlanComparisonTable } from "@/app/subscribe/SubscribeCardFlow";
import type { ApiPlan } from "@/lib/api";

afterEach(cleanup);

const plans: ApiPlan[] = [
  { id: 1, merchant: "m1", name: "Plan A", token: "t", amount: "1000000", period: 86400, active: 1, ledger: 1 },
  { id: 2, merchant: "m1", name: "Plan B", token: "t", amount: "2000000", period: 86400, active: 1, ledger: 1 },
  { id: 3, merchant: "m1", name: "Plan C", token: "t", amount: "3000000", period: 86400, active: 1, ledger: 1 },
];

describe("PlanComparisonTable", () => {
  it("renders only when >= 3 plans exist", () => {
    const { rerender } = render(
      <PlanComparisonTable
        plans={plans.slice(0, 2)}
        onSubscribe={() => {}}
        busyPlanId={null}
        maxChargesMap={{}}
        onMaxChargesChange={() => {}}
      />
    );
    expect(screen.queryByRole("table")).toBeNull();

    rerender(
      <PlanComparisonTable
        plans={plans}
        onSubscribe={() => {}}
        busyPlanId={null}
        maxChargesMap={{}}
        onMaxChargesChange={() => {}}
      />
    );
    const table = screen.getByRole("table");
    expect(table).toBeTruthy();
    expect(screen.getByRole("region", { name: /plan comparison table/i })).toBeTruthy();
  });

  it("is keyboard navigable with region tabIndex=0", () => {
    render(
      <PlanComparisonTable
        plans={plans}
        onSubscribe={() => {}}
        busyPlanId={null}
        maxChargesMap={{}}
        onMaxChargesChange={() => {}}
      />
    );
    const region = screen.getByRole("region");
    expect(region.tabIndex).toBe(0);
  });
});
