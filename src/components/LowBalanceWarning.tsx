"use client";

import { useI18n } from "@/i18n/provider";
import type { ApiMandate } from "@/lib/api";
import type { TokenMeta } from "@/lib/format";
import { nextDueCharge } from "@/lib/runway";

export function LowBalanceWarning({
  vaultBalance,
  nextChargeAmount,
  meta,
  loading = false,
  error = null,
  onDepositClick,
}: {
  vaultBalance: bigint | null;
  nextChargeAmount: bigint | null;
  meta: TokenMeta;
  loading?: boolean;
  error?: string | null;
  onDepositClick?: () => void;
}) {
  const { formatAmount } = useI18n();

  if (loading) {
    return (
      <aside
        role="status"
        aria-live="polite"
        className="panel flex items-center justify-between gap-3 border-edge/60 bg-surface/40 p-4 text-sm text-muted animate-pulse"
      >
        <span>{"Checking vault balance for upcoming charges…"}</span>
      </aside>
    );
  }

  if (error) {
    return (
      <aside
        role="alert"
        className="panel flex items-center justify-between gap-3 border-danger/40 bg-danger/10 p-4 text-sm text-danger"
      >
        <span>{`Could not verify vault balance for next charge: ${error}`}</span>
      </aside>
    );
  }

  if (vaultBalance === null || nextChargeAmount === null) {
    return null;
  }

  const isLow = vaultBalance < nextChargeAmount;

  if (!isLow) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="inline-block h-2 w-2 rounded-full bg-success" aria-hidden="true" />
        <span>{"Vault balance covers the next due charge."}</span>
      </div>
    );
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      className="panel flex flex-wrap items-center justify-between gap-3 border-warn/40 bg-warn/10 p-4 text-sm text-warn"
    >
      <div>
        <p className="font-semibold">
          {"Low vault balance warning"}
        </p>
        <p className="mt-1 text-xs text-muted">
          {`Your vault balance (${formatAmount(vaultBalance, meta)}) will not cover the next due charge of ${formatAmount(nextChargeAmount, meta)}. Top up your vault to avoid charge failures.`}
        </p>
      </div>
      {onDepositClick ? (
        <button
          type="button"
          onClick={onDepositClick}
          className="btn-primary text-xs"
        >
          {"Add vault funds"}
        </button>
      ) : null}
    </aside>
  );
}

/**
 * Account-page entry point: finds the next due charge and warns only when the
 * vault balance will not cover it. Lives here so the account route loads it
 * lazily instead of carrying it in its first-load bundle.
 */
export function AccountLowBalanceWarning({
  vaultBalance,
  mandates,
  vaultToken,
  meta,
  onDepositClick,
}: {
  vaultBalance: bigint | null;
  mandates: ApiMandate[] | null;
  vaultToken: string;
  meta: TokenMeta;
  onDepositClick?: () => void;
}) {
  const next = nextDueCharge(mandates, vaultToken);
  if (!next || vaultBalance === null || vaultBalance >= next.amount) return null;
  return (
    <LowBalanceWarning
      vaultBalance={vaultBalance}
      nextChargeAmount={next.amount}
      meta={meta}
      {...(onDepositClick ? { onDepositClick } : {})}
    />
  );
}
