import { describe, expect, it } from "vitest";
import { filterSubscribers, isActiveSubscriberStatus } from "@/lib/subscribers";

const mandates = [
  { plan_id: 1, status: "Active" },
  { plan_id: 2, status: "Paused" },
  { plan_id: 1, status: "Cancelled" },
  { plan_id: 2, status: "Completed" },
  { plan_id: 1, status: "PastDue" },
  { plan_id: 2, status: ["Ended"] },
];

describe("subscriber filters", () => {
  it("classifies active, paused and past-due as active and ended states as cancelled", () => {
    expect(isActiveSubscriberStatus("Active")).toBe(true);
    expect(isActiveSubscriberStatus("Paused")).toBe(true);
    expect(isActiveSubscriberStatus(["PastDue"])).toBe(true);
    expect(isActiveSubscriberStatus("Cancelled")).toBe(false);
    expect(isActiveSubscriberStatus("Completed")).toBe(false);
    expect(isActiveSubscriberStatus("Ended")).toBe(false);
  });

  it("returns every mandate when no filters are set", () => {
    expect(filterSubscribers(mandates)).toHaveLength(mandates.length);
    expect(filterSubscribers(mandates, { plan: "all", status: "all" })).toHaveLength(
      mandates.length,
    );
  });

  it("filters by plan id and keeps the original order", () => {
    expect(filterSubscribers(mandates, { plan: "1" }).map((m) => m.status)).toEqual([
      "Active",
      "Cancelled",
      "PastDue",
    ]);
    expect(filterSubscribers(mandates, { plan: 2 })).toHaveLength(3);
  });

  it("filters by active and cancelled status", () => {
    expect(
      filterSubscribers(mandates, { status: "active" }).map((m) => m.status),
    ).toEqual(["Active", "Paused", "PastDue"]);
    expect(
      filterSubscribers(mandates, { status: "cancelled" }).map((m) => m.status),
    ).toEqual(["Cancelled", "Completed", ["Ended"]]);
  });

  it("combines plan and status filters", () => {
    const result = filterSubscribers(mandates, { plan: "1", status: "active" });
    expect(result.map((m) => m.status)).toEqual(["Active", "PastDue"]);
    expect(filterSubscribers(mandates, { plan: "2", status: "active" })).toHaveLength(1);
  });

  it("leaves the list unchanged for an unreadable or empty plan filter", () => {
    expect(filterSubscribers(mandates, { plan: "not-a-plan" })).toHaveLength(
      mandates.length,
    );
    expect(filterSubscribers(mandates, { plan: "" })).toHaveLength(mandates.length);
  });
});
