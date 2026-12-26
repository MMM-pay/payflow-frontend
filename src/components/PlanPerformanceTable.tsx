"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { Empty, Notice, Panel, SkeletonRows } from "@/components/ui";
import { Money } from "@/components/Money";
import type { ApiMandate, ApiPlan } from "@/lib/api";
import type { TokenMeta } from "@/lib/format";
import { monthlyCommitment } from "@/lib/mrr";
import { metaFor } from "@/lib/token";
import {
  buildPlanPerformance,
  PERFORMANCE_WINDOWS,
  type PerformanceWindowDays,
} from "@/lib/plan-performance";

const WINDOW_LABELS: Record<PerformanceWindowDays, string> = {
  30: "Last 30 days",
  90: "Last 90 days",
  365: "Last 12 months",
};

/**
 * Per-plan subscriber, committed MRR and churn table.
 *
 * Derived entirely from the plans and mandates the dashboard already loads,
 * so it works in contract-only mode as well as with the indexer. The selected
 * window only changes the churn calculation; it is announced through the
 * table caption and the live region so changing it is not silent.
 */
export function PlanPerformanceTable({
  plans,
  mandates,
  metas,
  now,
}: {
  plans: ApiPlan[] | null;
  mandates: ApiMandate[] | null;
  metas: Map<string, TokenMeta>;
  now?: number;
}) {
  const { t: tr, formatNumber } = useI18n();
  const [windowDays, setWindowDays] = useState<PerformanceWindowDays>(90);
  const [defaultNow] = useState(() => Math.floor(Date.now() / 1000));
  const nowSeconds = now ?? defaultNow;

  const rows = useMemo(
    () =>
      plans === null || mandates === null
        ? []
        : buildPlanPerformance(plans, mandates, nowSeconds, windowDays),
    [plans, mandates, nowSeconds, windowDays],
  );
  const unreadableMrr = useMemo(
    () =>
      (mandates ?? []).some(
        (mandate) =>
          mandate.status === "Active" &&
          monthlyCommitment(mandate.amount, mandate.period) === null,
      ),
    [mandates],
  );

  return (
    <Panel
      title={tr("Plan performance")}
      subtitle={tr(
        "Active subscribers, committed MRR and churn for each plan in the selected window.",
      )}
      actions={
        <label
          htmlFor="plan-performance-window"
          className="flex items-center gap-2 text-sm text-muted"
        >
          <span>{tr("Window")}</span>
          <select
            id="plan-performance-window"
            className="input w-auto py-1"
            value={windowDays}
            onChange={(event) =>
              setWindowDays(Number(event.target.value) as PerformanceWindowDays)
            }
          >
            {PERFORMANCE_WINDOWS.map((days) => (
              <option key={days} value={days}>
                {tr(WINDOW_LABELS[days])}
              </option>
            ))}
          </select>
        </label>
      }
    >
      {plans === null || mandates === null ? (
        <SkeletonRows rows={2} label={tr("Loading plan performance")} />
      ) : plans.length === 0 ? (
        <Empty title={tr("No plan performance yet")}>
          {tr(
            "Publish a plan and share it to start tracking active subscribers, committed MRR and churn here.",
          )}
        </Empty>
      ) : (
        <>
          {unreadableMrr && (
            <div className="mb-3">
              <Notice tone="error">
                {tr(
                  "Committed MRR could not be read for one or more active subscriptions — an amount or billing period is missing.",
                )}
              </Notice>
            </div>
          )}
          <div
            className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            role="region"
            aria-label={tr("Plan performance table")}
            tabIndex={0}
          >
          <table className="w-full min-w-[560px] text-sm">
            <caption className="sr-only">
              {tr("Plan performance for the selected window")}
            </caption>
            <thead>
              <tr className="border-b border-edge text-xs uppercase tracking-wide text-muted">
                <th scope="col" className="py-2 pe-3 text-start font-medium">
                  {tr("Plan")}
                </th>
                <th scope="col" className="py-2 pe-3 text-end font-medium">
                  {tr("Active subscribers")}
                </th>
                <th scope="col" className="py-2 pe-3 text-end font-medium">
                  {tr("Committed MRR")}
                </th>
                <th scope="col" className="py-2 text-end font-medium">
                  {tr("Churn")}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const meta = metaFor(metas, row.token);
                const rate =
                  row.churnRate === null
                    ? "—"
                    : `${formatNumber(row.churnRate)}%`;
                return (
                  <tr key={row.planId} className="border-b border-edge/60 last:border-0">
                    <th scope="row" className="py-2 pe-3 text-start font-medium">
                      {row.name}
                    </th>
                    <td className="py-2 pe-3 text-end tabular-nums">
                      {formatNumber(row.subscribers)}
                    </td>
                    <td className="py-2 pe-3 text-end tabular-nums">
                      <Money amount={row.mrr} meta={meta} digits={4} />
                    </td>
                    <td className="py-2 text-end tabular-nums">
                      {row.churnRate === null
                        ? rate
                        : tr("{0} ({1} churned)", {
                            "0": rate,
                            "1": row.churned,
                          })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}
    </Panel>
  );
}
