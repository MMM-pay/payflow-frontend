"use client";

import { useI18n } from "@/i18n/provider";
import type { TokenMeta } from "@/lib/format";
import type { TokenRevenueRow } from "@/lib/revenue-breakdown";
import { Empty, Notice, SkeletonRows } from "@/components/ui";
import { Money } from "@/components/Money";

/**
 * Revenue split per settlement token, as a bar list plus a real table.
 *
 * Colours come from the accent and edge tokens so the chart follows the
 * active theme, and every value is a bigint formatted through `Money` — the
 * bars are decorative and hidden from assistive technology because the table
 * carries the same figures.
 */
export function RevenueByToken({
  rows,
  metas,
  loading = false,
  unavailable = false,
}: {
  rows: TokenRevenueRow[];
  metas: Map<string, TokenMeta>;
  loading?: boolean;
  unavailable?: boolean;
}) {
  const { t: tr, formatNumber } = useI18n();

  if (loading) {
    return <SkeletonRows rows={2} label={tr("Loading revenue by token")} />;
  }

  if (unavailable) {
    return (
      <Notice tone="info">
        {tr("Revenue split by token needs the payflow indexer or loaded mandate history, which is not reachable here yet.")}
      </Notice>
    );
  }

  if (rows.length === 0) {
    return (
      <Empty title={tr("No revenue by token yet")}>
        {tr("Publish a plan in any supported token and settle a charge to see how revenue splits across tokens.")}
      </Empty>
    );
  }

  const summary = tr("Revenue split across {0} settlement tokens.", { "0": rows.length });
  const anyEstimated = rows.some((row) => row.estimated);

  return (
    <div className="space-y-4">
      <div role="img" aria-label={summary} className="space-y-3">
        {rows.map((row) => {
          const meta = metas.get(row.token) ?? { symbol: row.token.slice(0, 4), decimals: 7 };
          const width = Math.max(0, Math.min(100, row.share));
          return (
            <div key={row.token}>
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">{meta.symbol}</span>
                <span className="text-muted tabular-nums">
                  <Money amount={row.net} meta={meta} digits={4} /> ({formatNumber(row.share)}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-fg/10" aria-hidden="true">
                <div className="h-2 rounded-full bg-accent" style={{ width: `${width}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {anyEstimated && (
        <p className="text-xs text-muted">
          {tr("Some tokens show an estimate derived from settled charges and mandate fee rates because the indexer's per-plan totals were not available.")}
        </p>
      )}

      <div
        className="overflow-x-auto rounded-lg border border-edge focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        role="region"
        aria-label={tr("Revenue by token table")}
        tabIndex={0}
      >
        <table className="w-full min-w-[34rem] text-start text-sm">
          <caption className="sr-only">
            {tr("Net revenue split by settlement token, including each token's share of the total.")}
          </caption>
          <thead>
            <tr className="border-b border-edge text-xs uppercase tracking-wide text-muted">
              <th scope="col" className="px-3 py-2 text-start font-medium">{tr("Token")}</th>
              <th scope="col" className="px-3 py-2 text-end font-medium">{tr("Charged")}</th>
              <th scope="col" className="px-3 py-2 text-end font-medium">{tr("Fee")}</th>
              <th scope="col" className="px-3 py-2 text-end font-medium">{tr("Net revenue")}</th>
              <th scope="col" className="px-3 py-2 text-end font-medium">{tr("Share")}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((row) => {
              const meta = metas.get(row.token) ?? { symbol: row.token.slice(0, 4), decimals: 7 };
              return (
                <tr key={row.token} className="border-b border-edge/60 last:border-0">
                  <th scope="row" className="px-3 py-2 text-start font-medium">
                    <span>{meta.symbol}</span>
                    <span className="sr-only"> {row.token}</span>
                    {row.estimated && (
                      <span className="ms-2 rounded-full bg-warn/15 px-2 py-0.5 text-xs font-medium text-warn">
                        {tr("Estimated")}
                      </span>
                    )}
                  </th>
                  <td className="px-3 py-2 text-end">
                    {row.gross === null ? "—" : <Money amount={row.gross} meta={meta} digits={4} />}
                  </td>
                  <td className="px-3 py-2 text-end text-muted">
                    {row.fee === null ? "—" : <Money amount={row.fee} meta={meta} digits={4} />}
                  </td>
                  <td className="px-3 py-2 text-end">
                    <Money amount={row.net} meta={meta} digits={4} />
                  </td>
                  <td className="px-3 py-2 text-end">{formatNumber(row.share)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
