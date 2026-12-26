import { describe, expect, it } from "vitest";
import {
  PLAN_VIEW_STORAGE_KEY,
  parsePlanView,
  readPlanView,
  writePlanView,
  type PlanViewStorage,
} from "@/lib/plan-view";

function memoryStorage(initial: Record<string, string> = {}): PlanViewStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe("plan view preference (#197)", () => {
  it("defaults to the active view so deactivated plans are hidden", () => {
    expect(parsePlanView(null)).toBe("active");
    expect(parsePlanView(undefined)).toBe("active");
    expect(parsePlanView("")).toBe("active");
    expect(parsePlanView("something-else")).toBe("active");
  });

  it("reads and writes the archive choice under one key", () => {
    const storage = memoryStorage();
    expect(readPlanView(storage)).toBe("active");

    writePlanView(storage, "archive");
    expect(storage.getItem(PLAN_VIEW_STORAGE_KEY)).toBe("archive");
    expect(readPlanView(storage)).toBe("archive");

    writePlanView(storage, "active");
    expect(readPlanView(storage)).toBe("active");
  });

  it("survives blocked storage without throwing", () => {
    const blocked: PlanViewStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readPlanView(blocked)).toBe("active");
    expect(() => writePlanView(blocked, "archive")).not.toThrow();
    expect(readPlanView(null)).toBe("active");
    expect(() => writePlanView(null, "archive")).not.toThrow();
  });
});
