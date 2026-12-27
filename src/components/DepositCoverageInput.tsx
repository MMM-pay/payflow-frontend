"use client";

import { useId, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { AmountInput } from "@/components/AmountInput";
import { LoadingButton } from "@/components/LoadingButton";
import { FieldHint, InlineError } from "@/components/ui";
import {
  DEFAULT_DEPOSIT_PERIOD_SECONDS,
  DEFAULT_DEPOSIT_PERIODS,
  DEFAULT_MIN_DEPOSIT_PERIODS,
  PERIODS_ERROR,
  amountForPeriods,
  depositCoverage,
  depositDuration,
  depositMinimumWarning,
  parseDepositPeriods,
  periodsForAmount,
  periodsToAmountText,
} from "@/lib/deposit-amount";
import { fromStroops } from "@/lib/format";

/**
 * The vault deposit field, expressible in periods or in the token itself.
 *
 * Both inputs are always visible and always agree: typing "3" in periods fills
 * the amount with three plan prices, and typing an amount derives the whole
 * periods it covers. The plan price is the only conversion factor, so the two
 * never drift — and a partial amount (less than one period) is still a valid
 * deposit, it simply covers no full period.
 *
 * The deposit itself is a `LoadingButton`, so a slow wallet cannot be opened
 * twice by a double click.
 */
export function DepositCoverageInput({
  planAmount,
  decimals,
  symbol,
  busy = false,
  disabled = false,
  periodSeconds = DEFAULT_DEPOSIT_PERIOD_SECONDS,
  feeBps = null,
  warnBelowPeriods = DEFAULT_MIN_DEPOSIT_PERIODS,
  onDeposit,
  initialAmount,
  ctaLabel,
}: {
  /** Price of one charge, in the token's smallest unit. */
  planAmount: string | bigint;
  decimals: number;
  symbol: string;
  onDeposit: (amount: bigint) => void | Promise<void>;
  busy?: boolean;
  disabled?: boolean;
  /** Length of one billing period in seconds, for the plain-time estimate. */
  periodSeconds?: number;
  /** Protocol fee in basis points, when known, for the low-deposit warning. */
  feeBps?: number | null;
  /** Warn when the deposit covers fewer than this many full periods. */
  warnBelowPeriods?: number;
  initialAmount?: bigint | undefined;
  ctaLabel?: string | undefined;
}) {
  const { t: tr, localeTag, checkAmount, parseAmount } = useI18n();
  const id = useId();
  const periodsId = `${id}-periods`;
  const amountId = `${id}-amount`;
  const summaryId = `${id}-summary`;
  const errorId = `${id}-error`;

  const [periods, setPeriods] = useState(() =>
    initialAmount !== undefined
      ? String(periodsForAmount(initialAmount, planAmount) ?? DEFAULT_DEPOSIT_PERIODS)
      : String(DEFAULT_DEPOSIT_PERIODS)
  );
  const [amount, setAmount] = useState(() =>
    initialAmount !== undefined
      ? fromStroops(initialAmount, decimals, decimals)
      : periodsToAmountText(DEFAULT_DEPOSIT_PERIODS, planAmount, decimals),
  );

  function changePeriods(next: string) {
    setPeriods(next);
    const count = parseDepositPeriods(next);
    const total = count === null ? null : amountForPeriods(count, planAmount);
    setAmount(total === null ? "" : fromStroops(total, decimals, decimals));
  }

  function changeAmount(next: string) {
    setAmount(next);
    if (next.trim() === "") {
      setPeriods("");
      return;
    }
    // Only a value the deposit could actually use updates the periods field:
    // a half-typed decimal leaves it alone rather than flickering to zero.
    if (!checkAmount(next, decimals).ok) return;
    const covered = periodsForAmount(parseAmount(next, decimals), planAmount);
    // Less than one full period is a valid deposit. Clearing the periods field
    // keeps it from showing a rejected "0" while the warning explains that it
    // covers no full period yet.
    if (covered !== null) setPeriods(covered > 0 ? String(covered) : "");
  }

  const coverage = depositCoverage(
    "amount",
    amount,
    planAmount,
    decimals,
    localeTag,
  );
  // A periods draft that is not a number is reported even when the amount it
  // produced still parses, because the subscriber is looking at that field.
  const periodsInvalid =
    periods.trim() !== "" && parseDepositPeriods(periods) === null
      ? PERIODS_ERROR
      : null;
  const error = periodsInvalid ?? coverage.error;
  const ready = !error && coverage.amount !== null && coverage.amount > 0n;
  const duration = depositDuration(coverage.periods, periodSeconds);
  const humanCoverage = duration
    ? tr("about {0} {1}", {
        "0": duration.count,
        "1": tr(duration.count === 1 ? duration.unit : `${duration.unit}s`),
      })
    : null;
  const warning = !error
    ? depositMinimumWarning(coverage.amount, planAmount, feeBps, warnBelowPeriods)
    : null;

  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={periodsId}>
            {tr("Periods")}
          </label>
          <input
            id={periodsId}
            className="input"
            inputMode="numeric"
            autoComplete="off"
            value={periods}
            disabled={disabled || busy}
            aria-invalid={periodsInvalid ? true : undefined}
            aria-describedby={error ? errorId : summaryId}
            onChange={(event) => changePeriods(event.target.value)}
          />
        </div>
        <AmountInput
          id={amountId}
          label={tr("Amount ({0})", { "0": symbol })}
          value={amount}
          onChange={changeAmount}
          decimals={decimals}
          disabled={disabled || busy}
          hideError
          invalid={Boolean(error)}
          describedBy={error ? errorId : summaryId}
          hint={humanCoverage ? tr("Covers {0}", { "0": humanCoverage }) : undefined}
        />
      </div>
      {warning && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn"
        >
          {warning.requiredPeriods === 1
            ? tr("This deposit does not cover a full period plus fees. Add at least {0} {1}.", {
                "0": fromStroops(warning.shortfall, decimals, decimals),
                "1": symbol,
              })
            : tr("This deposit does not cover {0} full periods plus fees. Add at least {1} {2}.", {
                "0": warning.requiredPeriods,
                "1": fromStroops(warning.shortfall, decimals, decimals),
                "2": symbol,
              })}
        </p>
      )}
      {error ? (
        <InlineError id={errorId} className="">
          {error}
        </InlineError>
      ) : (
        <FieldHint id={summaryId} className="" live>
          {coverage.periods === null || coverage.amount === null
            ? tr("Enter a coverage amount to see how many periods it funds.")
            : tr("{0} {1} covers {2}.", {
                "0": fromStroops(coverage.amount, decimals, decimals),
                "1": symbol,
                "2":
                  coverage.periods === 1
                    ? tr("1 period")
                    : tr("{0} periods", { "0": coverage.periods }),
              })}
        </FieldHint>
      )}
      <LoadingButton
        variant="primary"
        className="w-full text-xs"
        loading={busy}
        loadingText={tr("Depositing…")}
        disabled={disabled || !ready}
        onClick={() => {
          if (coverage.amount !== null) void onDeposit(coverage.amount);
        }}
      >
        {ctaLabel ?? tr("Deposit")}
      </LoadingButton>
    </div>
  );
}
