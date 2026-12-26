// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanAuditLogTable } from "@/components/PlanAuditLogTable";
import type { ApiPlanAuditLog } from "@/lib/api";

const apiMock = vi.hoisted(() => ({
  planAuditLog: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("PlanAuditLogTable", () => {
  it("renders plan audit log correctly and supports filtering by plan", async () => {
    const auditLogData: ApiPlanAuditLog = {
      entries: [
        {
          event_id: "ev-1",
          timestamp: 1700000000,
          actor: "GAKOHW5FUKSF3SXQQWLD647RQJPOR5RZOS4ITSMWC5NPC67DEXXYU43H",
          plan_id: 1,
          change_type: "price_change",
          old_value: "10000000",
          new_value: "15000000",
        },
        {
          event_id: "ev-2",
          timestamp: 1700001000,
          actor: "GAKOHW5FUKSF3SXQQWLD647RQJPOR5RZOS4ITSMWC5NPC67DEXXYU43H",
          plan_id: 2,
          change_type: "deactivation",
          old_value: "1",
          new_value: "0",
        },
      ],
    };

    apiMock.planAuditLog.mockResolvedValue(auditLogData);

    render(
      <PlanAuditLogTable
        merchant="GAKOHW5FUKSF3SXQQWLD647RQJPOR5RZOS4ITSMWC5NPC67DEXXYU43H"
        apiConfigured={true}
        availablePlanIds={[1, 2]}
      />
    );

    await waitFor(() => expect(screen.getByText("price_change")).toBeTruthy());

    const table = screen.getByRole("table", { name: "Plan audit log table" });
    const headers = Array.from(table.querySelectorAll("thead th"));
    expect(headers.map((h) => h.textContent)).toEqual([
      "Timestamp",
      "Plan",
      "Actor",
      "Change type",
      "Old value",
      "New value",
    ]);

    expect(screen.getByText("price_change")).toBeTruthy();
    expect(screen.getByText("deactivation")).toBeTruthy();
    expect(within(table).getByText("Plan #1")).toBeTruthy();
    expect(within(table).getByText("Plan #2")).toBeTruthy();

    // Test filter selection
    const select = screen.getByLabelText("Filter by plan:");
    fireEvent.change(select, { target: { value: "1" } });

    // The reload starts in a promise chain, so the call lands a microtask later.
    await waitFor(() =>
      expect(apiMock.planAuditLog).toHaveBeenCalledWith(
        "GAKOHW5FUKSF3SXQQWLD647RQJPOR5RZOS4ITSMWC5NPC67DEXXYU43H",
        1,
      ),
    );
  });
});
