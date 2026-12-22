"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/provider";
import type { ApiMandate } from "@/lib/api";
import type { TokenMeta } from "@/lib/format";
import { buildMandateOverview } from "@/lib/mandate-overview";
import { Money } from "@/components/Money";
import { Empty, Notice, Panel, SkeletonRows, TimeAgo } from "@/components/ui";

/**
 * One view of every active subscription with its next charge date and whether
 * the subscriber's vault covers that charge.
 *
 * The data comes from the same mandate list and vault balance the account page
 * already loads, so it works in contract-only mode too. The layout is a real
 * table with scoped headers, wrapped in a focusable region so a keyboard user
 * can scroll it at narrow widths, and uses only theme colour tokens.
 */
export function MandateOverview({
  mandates,
  balance,
  vaultToken,
  vaultMeta,
  loading = false,
  error = null,
  onRetry,
}: {
  mandates: readonly ApiMandate[] | null;
  balance: bigint | null;
  vaultToken: string;
  vaultMeta: TokenMeta;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  const { t: tr, formatAmount, formatDate, translateMessage } = useI18n();

  const overview = buildMandateOverview(mandates, balance, vaultToken);

  return (
    <Panel
      title={tr("Subscriptions overview")}
      subtitle={tr("Every active subscription, when it charges next, and how your vault covers it.")}
    >
      {error ? (
        <div className="space-y-3">
          <Notice tone="error">{translateMessage(error)}</Notice>
          {onRetry && (
            <button type="button" className="btn-ghost" onClick={onRetry}>
              {tr("Retry overview")}
            </button>
          )}
        </div>
      ) : loading || mandates === null ? (
        <SkeletonRows rows={3} label={tr("Loading subscription overview")} />
      ) : overview.rows.length === 0 ? (
        <Empty title={tr("No active subscriptions")}>
          {tr("Paused and ended subscriptions do not charge next. Active subscriptions appear here with their next charge date and vault coverage.")}
        </Empty>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            {tr("Vault balance")}: {balance === null ? "…" : formatAmount(balance, vaultMeta)}
            {" · "}
            {tr("Next charges")}: {formatAmount(overview.committed, vaultMeta)}
            {" · "}
            {overview.shortfall > 0n ? (
              <span className="text-danger">
                {tr("Short by")} {formatAmount(overview.shortfall, vaultMeta)}
              </span>
            ) : (
              <span className="text-accent">{tr("Covered")}</span>
            )}
          </p>

          <div
            role="region"
            aria-label={tr("Subscription overview table")}
            tabIndex={0}
            className="relative overflow-x-auto rounded-lg border border-edge focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                {tr("Active subscriptions with their next charge and vault coverage, soonest first.")}
              </caption>
              <thead className="border-b border-edge text-xs uppercase text-muted">
                <tr>
                  <th scope="col" className="py-2 pe-4 ps-4">{tr("Subscription")}</th>
                  <th scope="col" className="py-2 px-4">{tr("Next charge")}</th>
                  <th scope="col" className="py-2 px-4 text-right">{tr("Amount")}</th>
                  <th scope="col" className="py-2 ps-4 pe-4">{tr("Vault coverage")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {overview.rows.map((row) => (
                  <tr key={row.mandate.id} className="hover:bg-surface/50">
                    <td className="py-3 pe-4 ps-4">
                      <Link
                        href={`/mandates/?id=${row.mandate.id}`}
                        className="font-medium text-soft hover:underline focus:outline-none focus:ring-1 focus:ring-accent rounded"
                        aria-label={tr("Open subscription #{0}", { "0": row.mandate.id })}
                      >
                        #{row.mandate.id}
                      </Link>
                      <span className="ms-2 text-xs text-muted">
                        {/* A past-due mandate is still active but needs a top-up. */}
                        {row.status === "PastDue" ? tr("Past due") : tr("Active")}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {row.nextCharge !== null ? (
                        <>
                          <TimeAgo value={row.nextCharge} />
                          <div className="text-xs text-muted">{formatDate(row.nextCharge)}</div>
                        </>
                      ) : (
                        <span className="text-muted">{tr("None")}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right text-end font-medium font-mono tabular-nums">
                      <Money amount={row.amount} meta={vaultMeta} digits={4} />
                    </td>
                    <td className="py-3 ps-4 pe-4">
                      {row.coverage === "covered" ? (
                        <span className="text-accent">{tr("Covered")}</span>
                      ) : row.coverage === "short" ? (
                        <span className="text-danger">
                          <span className="sr-only">{tr("Short by")}{" "}</span>
                          <Money amount={row.shortfall} meta={vaultMeta} digits={4} />
                        </span>
                      ) : (
                        <span className="text-muted">{tr("Unknown")}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Panel>
  );
}
