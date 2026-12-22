import type { MerchantChurnMonth } from "./churn";
import type { RevenuePoint } from "./revenue";

/**
 * Monthly merchant statement: one calendar month (UTC) of gross revenue,
 * protocol fees, net revenue, and subscriber movement.
 *
 * Pure functions only. Every amount is a bigint in the token's smallest unit;
 * no step converts money to a float. The backend revenue and churn endpoints
 * are optional, so a missing report is kept distinct from a zero value and the
 * page can explain what is unavailable instead of printing misleading zeros.
 */

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Parse a `YYYY-MM` month key; returns null for any other shape. */
export function parseStatementMonth(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) return null;
  const year = Number(trimmed.slice(0, 4));
  if (year < 1970 || year > 9999) return null;
  return trimmed;
}

/** The current UTC month key, e.g. "2026-12". */
export function currentStatementMonth(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${d.getUTCFullYear()}-${month}`;
}

/** Unix-second bounds of a month: `from` inclusive, `to` exclusive. */
export function statementMonthRange(month: string): { from: number; to: number } | null {
  const parsed = parseStatementMonth(month);
  if (!parsed) return null;
  const year = Number(parsed.slice(0, 4));
  const monthIndex = Number(parsed.slice(5, 7)) - 1;
  const from = Date.UTC(year, monthIndex, 1) / 1000;
  const to = Date.UTC(year, monthIndex + 1, 1) / 1000;
  return { from, to };
}

/** Human label for a month key, e.g. "December 2026". */
export function statementMonthLabel(month: string): string {
  const parsed = parseStatementMonth(month);
  if (!parsed) return month;
  const year = Number(parsed.slice(0, 4));
  const monthIndex = Number(parsed.slice(5, 7)) - 1;
  return `${MONTH_NAMES[monthIndex] ?? parsed} ${year}`;
}

/** One day row of the statement, for the printable breakdown. */
export interface StatementDay {
  /** Unix seconds at UTC midnight. */
  start: number;
  gross: bigint;
  fee: bigint;
  net: bigint;
}

export interface MonthlyStatement {
  month: string;
  from: number;
  to: number;
  gross: bigint;
  fees: bigint;
  net: bigint;
  /** New subscriptions whose lifecycle event fell in the month. */
  newSubscribers: number | null;
  /** Subscriptions that ended in the month (cancelled, ended, completed). */
  lostSubscribers: number | null;
  /** Net subscriber change reported by the churn endpoint. */
  netSubscriberChange: number | null;
  /** Daily revenue rows inside the month, sorted by day. */
  days: StatementDay[];
  /** Whether the revenue endpoint returned readable data. */
  hasRevenue: boolean;
  /** Whether the churn endpoint returned a readable month bucket. */
  hasChurn: boolean;
}

export interface StatementInput {
  month: string;
  /** Parsed revenue series, or null when the endpoint was unavailable. */
  revenue: RevenuePoint[] | null;
  /** Parsed churn series, or null when the endpoint was unavailable. */
  churn: MerchantChurnMonth[] | null;
}

/**
 * Build one month's statement from the revenue and churn reports.
 *
 * Revenue points outside the month are ignored. A day that has no point is
 * not invented: the breakdown lists only the days the backend reported.
 * Churn counts come from the matching `YYYY-MM` bucket; another month's
 * bucket is not used as a fallback.
 */
export function buildMonthlyStatement(input: StatementInput): MonthlyStatement {
  const month = parseStatementMonth(input.month) ?? currentStatementMonth();
  const range = statementMonthRange(month) ?? { from: 0, to: 0 };
  const { from, to } = range;

  const hasRevenue = input.revenue !== null;
  const inMonth = (input.revenue ?? []).filter((p) => p.start >= from && p.start < to);
  let gross = 0n;
  let fees = 0n;
  let net = 0n;
  const days: StatementDay[] = [];
  for (const point of inMonth) {
    gross += point.gross;
    fees += point.fee;
    net += point.net;
    days.push({ start: point.start, gross: point.gross, fee: point.fee, net: point.net });
  }
  days.sort((a, b) => a.start - b.start);

  const churnMonth = (input.churn ?? []).find((row) => row.bucket === month) ?? null;
  const hasChurn = input.churn !== null;
  const newSubscribers = churnMonth ? churnMonth.started : null;
  const lostSubscribers = churnMonth
    ? churnMonth.cancelled + churnMonth.ended + churnMonth.completed
    : null;
  const netSubscriberChange = churnMonth ? churnMonth.net : null;

  return {
    month,
    from,
    to,
    gross,
    fees,
    net,
    newSubscribers,
    lostSubscribers,
    netSubscriberChange,
    days,
    hasRevenue,
    hasChurn,
  };
}
