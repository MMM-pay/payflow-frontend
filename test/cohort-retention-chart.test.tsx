// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CohortRetentionChart, type CohortData } from "@/components/CohortRetentionChart";

afterEach(cleanup);

const cohortData: CohortData[] = [
  { cohort: "Nov 2026", retention: [100, 85, 70, 50] },
  { cohort: "Dec 2026", retention: [100, 90, 75] },
];

describe("CohortRetentionChart", () => {
  it("renders signup cohort rows and month columns with retention percentages", () => {
    render(<CohortRetentionChart data={cohortData} />);
    expect(screen.getByText("Nov 2026")).toBeTruthy();
    expect(screen.getByText("Dec 2026")).toBeTruthy();
    expect(screen.getAllByText("100%").length).toBeGreaterThan(0);
    expect(screen.getByText("85%")).toBeTruthy();
    expect(screen.getByText("70%")).toBeTruthy();
  });
});
