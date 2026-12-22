import type { ApiChargeAttempt } from "./api";

/** How many failed attempts in a row a mandate needs to be flagged at risk. */
export const REPEATED_FAILURE_THRESHOLD = 2;

export interface MandateRisk {
  mandateId: number;
  /** Number of consecutive failures ending at the newest attempt. */
  failureStreak: number;
  /** Unix seconds of the newest failed attempt. */
  lastFailureAt: number;
  /** Backend error text for the newest failed attempt, when it supplied one. */
  lastErrorMessage: string | null;
}

function sortAttempts(attempts: readonly ApiChargeAttempt[]): ApiChargeAttempt[] {
  return [...attempts].sort(
    (a, b) => a.attempted_at - b.attempted_at || a.id - b.id,
  );
}

/**
 * The trailing run of failed attempts, oldest first.
 *
 * A later success clears the run: a mandate that failed twice and then
 * recovered is not "still failing", so only failures after the newest
 * successful attempt count.
 */
export function failureStreak(
  attempts: readonly ApiChargeAttempt[] | null | undefined,
): ApiChargeAttempt[] {
  if (!attempts || attempts.length === 0) return [];
  const sorted = sortAttempts(attempts);
  const streak: ApiChargeAttempt[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const attempt = sorted[i]!;
    if (attempt.result !== "failed") break;
    streak.unshift(attempt);
  }
  return streak;
}

/**
 * Describe why a mandate is at risk, or null when its recent charges are
 * succeeding (or the backend could not say). Pure, so the threshold and the
 * recovery rule are easy to test without rendering the dashboard.
 */
export function mandateRisk(
  attempts: readonly ApiChargeAttempt[] | null | undefined,
  threshold: number = REPEATED_FAILURE_THRESHOLD,
): MandateRisk | null {
  if (!Number.isFinite(threshold) || threshold < 1) return null;
  const streak = failureStreak(attempts);
  if (streak.length < threshold) return null;
  const last = streak[streak.length - 1]!;
  return {
    mandateId: last.mandate_id,
    failureStreak: streak.length,
    lastFailureAt: last.attempted_at,
    lastErrorMessage: last.error_message,
  };
}

/**
 * Risk summaries for every mandate with repeated trailing failures, most
 * failures first. A null or empty attempts map yields no risks (the source
 * cannot say), never a false "healthy" badge.
 */
export function findAtRiskMandates(
  attemptsByMandate: Record<number, readonly ApiChargeAttempt[] | null | undefined>,
  threshold: number = REPEATED_FAILURE_THRESHOLD,
): MandateRisk[] {
  const risks: MandateRisk[] = [];
  for (const attempts of Object.values(attemptsByMandate)) {
    const risk = mandateRisk(attempts, threshold);
    if (risk) risks.push(risk);
  }
  return risks.sort(
    (a, b) => b.failureStreak - a.failureStreak || b.lastFailureAt - a.lastFailureAt,
  );
}
