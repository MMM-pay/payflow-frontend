import { checkAmount, feeSplit, fromStroops, parseAmount } from "./format";

/**
 * Deposit coverage in the units a subscriber thinks in.
 *
 * The vault holds a raw amount, but a subscriber usually wants a number of
 * billing periods covered. The two are the same thing at a fixed plan price,
 * so the subscribe page keeps both fields in step: editing periods rewrites
 * the amount, and editing the amount derives the whole periods it covers
 * (rounded down, because half a period is not coverage).
 */

export type DepositMode = "periods" | "amount";

/** How many periods the guided flow suggests funding. */
export const DEFAULT_DEPOSIT_PERIODS = 3;

/** A 30-day month, matching the monthly period preset. */
export const DEFAULT_DEPOSIT_PERIOD_SECONDS = 2_592_000;

/** Warn when a deposit covers fewer than this many full periods. */
export const DEFAULT_MIN_DEPOSIT_PERIODS = 1;

export const PERIODS_ERROR = "Enter a whole number of periods.";

function planPrice(planAmount: string | bigint): bigint {
  if (typeof planAmount === "bigint") return planAmount > 0n ? planAmount : 0n;
  try {
    const parsed = BigInt(planAmount.trim());
    return parsed > 0n ? parsed : 0n;
  } catch {
    return 0n;
  }
}

/** A positive whole number of periods, or null when the field is not one. */
export function parseDepositPeriods(input: string): number | null {
  const text = input.trim();
  if (!/^\d+$/.test(text)) return null;
  const periods = Number(text);
  return Number.isSafeInteger(periods) && periods > 0 ? periods : null;
}

/** The amount that covers `periods` charges, or null for an unusable input. */
export function amountForPeriods(
  periods: number | string,
  planAmount: string | bigint,
): bigint | null {
  const count = typeof periods === "number" ? periods : parseDepositPeriods(periods);
  const price = planPrice(planAmount);
  if (count === null || count <= 0 || price === 0n) return null;
  return price * BigInt(count);
}

/**
 * Whole periods an amount covers, or null when there is no price to divide by.
 * A deposit below one period's price covers 0 periods — it is still a valid
 * deposit, so this is not an error.
 */
export function periodsForAmount(
  amount: bigint,
  planAmount: string | bigint,
): number | null {
  const price = planPrice(planAmount);
  if (price === 0n || amount < 0n) return null;
  return Number(amount / price);
}

export interface DepositCoverage {
  /** Whole periods covered, when the input parses. */
  periods: number | null;
  /** The amount in the token's smallest unit, when the input parses. */
  amount: bigint | null;
  /** Why this deposit cannot be submitted, or null. */
  error: string | null;
}

/**
 * Validate whichever field the subscriber is editing and report both units.
 *
 * A malformed amount keeps the raw text visible on the page; this only decides
 * whether the Deposit button may fire.
 */
export function depositCoverage(
  mode: DepositMode,
  input: string,
  planAmount: string | bigint,
  decimals: number,
  locale?: string,
): DepositCoverage {
  const price = planPrice(planAmount);
  if (price === 0n) {
    return { periods: null, amount: null, error: "This plan has no price to cover." };
  }

  if (mode === "periods") {
    const periods = parseDepositPeriods(input);
    if (periods === null) {
      return { periods: null, amount: null, error: PERIODS_ERROR };
    }
    return { periods, amount: price * BigInt(periods), error: null };
  }

  const check = checkAmount(input, decimals, locale);
  if (!check.ok) return { periods: null, amount: null, error: check.message };
  const amount = parseAmount(input, decimals, locale);
  return { periods: periodsForAmount(amount, price), amount, error: null };
}

/** The amount field's text for a period count, e.g. "10" for two 5 XLM periods. */
export function periodsToAmountText(
  periods: number,
  planAmount: string | bigint,
  decimals: number,
): string {
  const amount = amountForPeriods(periods, planAmount);
  return amount === null ? "" : fromStroops(amount, decimals, decimals);
}

export type DepositDurationUnit =
  | "year"
  | "month"
  | "week"
  | "day"
  | "hour"
  | "minute"
  | "second";

export interface DepositDuration {
  count: number;
  unit: DepositDurationUnit;
}

const DURATION_UNITS: ReadonlyArray<{ unit: DepositDurationUnit; seconds: number }> = [
  { unit: "year", seconds: 31_536_000 },
  { unit: "month", seconds: 2_592_000 },
  { unit: "week", seconds: 604_800 },
  { unit: "day", seconds: 86_400 },
  { unit: "hour", seconds: 3_600 },
  { unit: "minute", seconds: 60 },
  { unit: "second", seconds: 1 },
];

/**
 * Express a covered number of periods in plain time, e.g. 4 monthly periods
 * as `{ count: 4, unit: "month" }`.
 *
 * The largest whole unit the coverage reaches is chosen and rounded, so four
 * monthly periods is "about 4 months", 90 days is "about 3 months" and 90
 * seconds is "about 2 minutes" rather than "about 90 seconds".
 */
export function depositDuration(
  periods: number | null,
  periodSeconds: number = DEFAULT_DEPOSIT_PERIOD_SECONDS,
): DepositDuration | null {
  if (periods === null || !Number.isFinite(periods) || periods <= 0) return null;
  if (!Number.isFinite(periodSeconds) || periodSeconds <= 0) return null;
  const total = periods * periodSeconds;
  if (!Number.isFinite(total) || total <= 0) return null;

  for (const entry of DURATION_UNITS) {
    if (total >= entry.seconds) {
      return { count: Math.max(1, Math.round(total / entry.seconds)), unit: entry.unit };
    }
  }
  return { count: 1, unit: "second" };
}

/** English phrase for a duration, or null when there is no coverage yet. */
export function formatDepositDuration(duration: DepositDuration | null): string | null {
  if (duration === null) return null;
  const unit = duration.count === 1 ? duration.unit : `${duration.unit}s`;
  return `about ${duration.count} ${unit}`;
}

/** Convenience form of `depositDuration` that returns "about 4 months". */
export function coverageDurationText(
  periods: number | null,
  periodSeconds: number = DEFAULT_DEPOSIT_PERIOD_SECONDS,
): string | null {
  return formatDepositDuration(depositDuration(periods, periodSeconds));
}

export interface DepositWarning {
  /** How much more the subscriber must add to cover the minimum. */
  shortfall: bigint;
  /** How many full periods the minimum asks for. */
  requiredPeriods: number;
}

/**
 * A gentle warning when a deposit will not cover the minimum number of full
 * periods plus the protocol fee on each period.
 *
 * A deposit below the minimum is still valid and can be submitted; this only
 * tells the subscriber what it will not cover. When the fee rate is unknown,
 * only the plan price is checked rather than guessing a fee.
 */
export function depositMinimumWarning(
  amount: bigint | null,
  planAmount: string | bigint,
  feeBps: number | null | undefined = null,
  minPeriods: number = DEFAULT_MIN_DEPOSIT_PERIODS,
): DepositWarning | null {
  const price = planPrice(planAmount);
  if (amount === null || amount <= 0n || price === 0n) return null;
  if (!Number.isFinite(minPeriods) || minPeriods <= 0) return null;
  const periods = Math.max(1, Math.trunc(minPeriods));
  const feePerPeriod =
    feeBps !== null && feeBps !== undefined && Number.isFinite(feeBps)
      ? feeSplit(price, feeBps).fee
      : 0n;
  const required = (price + feePerPeriod) * BigInt(periods);
  if (amount >= required) return null;
  return { shortfall: required - amount, requiredPeriods: periods };
}
