import { describe, expect, it } from "vitest";
import type { ApiChargeAttempt } from "@/lib/api";
import { failureStreak, findAtRiskMandates, mandateRisk } from "@/lib/charge-health";

function attempt(
  overrides: Partial<ApiChargeAttempt> & { id: number; mandate_id: number; attempted_at: number },
): ApiChargeAttempt {
  return {
    result: "failed",
    error_code: 5,
    error_message: "Insufficient vault balance",
    tx_hash: null,
    ...overrides,
  };
}

describe("charge health", () => {
  it("counts the trailing run of failed attempts oldest first", () => {
    const attempts = [
      attempt({ id: 3, mandate_id: 1, attempted_at: 300 }),
      attempt({ id: 1, mandate_id: 1, attempted_at: 100 }),
      attempt({ id: 2, mandate_id: 1, attempted_at: 200 }),
    ];
    expect(failureStreak(attempts).map((a) => a.id)).toEqual([1, 2, 3]);
  });

  it("flags a mandate after two consecutive failures", () => {
    const attempts = [
      attempt({ id: 1, mandate_id: 7, attempted_at: 100 }),
      attempt({ id: 2, mandate_id: 7, attempted_at: 200, error_message: null }),
    ];
    expect(mandateRisk(attempts)).toMatchObject({
      mandateId: 7,
      failureStreak: 2,
      lastFailureAt: 200,
      lastErrorMessage: null,
    });
  });

  it("does not flag a mandate below the threshold", () => {
    expect(
      mandateRisk([attempt({ id: 1, mandate_id: 7, attempted_at: 100 })]),
    ).toBeNull();
    expect(mandateRisk(null)).toBeNull();
    expect(mandateRisk([])).toBeNull();
    expect(mandateRisk([], 0)).toBeNull();
  });

  it("clears the streak after a later success", () => {
    const attempts = [
      attempt({ id: 1, mandate_id: 7, attempted_at: 100 }),
      attempt({ id: 2, mandate_id: 7, attempted_at: 200 }),
      attempt({
        id: 3,
        mandate_id: 7,
        attempted_at: 300,
        result: "success",
        error_code: null,
        error_message: null,
        tx_hash: "abc",
      }),
    ];
    expect(failureStreak(attempts)).toEqual([]);
    expect(mandateRisk(attempts)).toBeNull();
  });

  it("orders at-risk mandates by failure streak and last failure", () => {
    const risks = findAtRiskMandates({
      1: [
        attempt({ id: 1, mandate_id: 1, attempted_at: 100 }),
        attempt({ id: 2, mandate_id: 1, attempted_at: 200 }),
      ],
      2: [
        attempt({ id: 3, mandate_id: 2, attempted_at: 100 }),
        attempt({ id: 4, mandate_id: 2, attempted_at: 200 }),
        attempt({ id: 5, mandate_id: 2, attempted_at: 300 }),
      ],
      3: [attempt({ id: 6, mandate_id: 3, attempted_at: 100 })],
      4: null,
    });
    expect(risks.map((r) => r.mandateId)).toEqual([2, 1]);
  });
});
