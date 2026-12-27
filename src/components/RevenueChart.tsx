"use client";

import { useI18n } from "@/i18n/provider";
import { useReducedData } from "@/lib/useReducedData";
import { useReducedMotion } from "@/lib/useReducedMotion";

import { useId, useMemo, useState } from "react";
import type { TokenMeta } from "@/lib/format";
import { scaleSeries, toPolyline, totalNet, type BucketSize, type RevenuePoint } from "@/lib/revenue";

function totalGross(points: RevenuePoint[]): bigint {
  return points.reduce((sum, p) => sum + p.gross, 0n);
}
import { Money } from "@/components/Money";
import { chartColor } from "@/lib/chart-theme";

/**
 * Net revenue over time, drawn with plain SVG.
 *
 * No charting library: this is one polyline, and a dependency that ships its
 * own colours would fight the dark palette in `globals.css` rather than follow
 * it. Colours come from the same accent and edge tokens as everything else, so
 * the chart follows the theme rather than hardcoding hex values.
 *
 * Two things a chart must not be:
 *
 * - Unreadable without sight. The `svg` carries an accessible name summarising
 *   the range, total and peak, and the same numbers are available as a real
 *   `<table>` behind a disclosure — a table, not a `div` grid, so a screen
 *   reader can associate the header with each figure.
 * - Imprecise. Every amount is a bigint in the token's smallest unit from the
 *   API to the pixel, and the table prints the same figures the line encodes.
 */

const WIDTH = 640;
const HEIGHT = 180;
const PADDING = 6;

export function RevenueChart({
  points,
  size,
  meta,
}: {
  points: RevenuePoint[];
  size: BucketSize;
  meta: TokenMeta;
}) {
  const { formatAmount, t: tr, describeSeries, formatBucketLabel, bucketTitle } = useI18n();
  const tableId = useId();
  const reducedMotion = useReducedMotion();
  const reducedData = useReducedData();
  const [showVisual, setShowVisual] = useState(false);
  const [view, setView] = useState<"net" | "gross">("net");
  const deferVisual = reducedData && !showVisual;
  // Reuse scaleSeries (which reads .net) by mapping gross into the net field
  // when the gross view is active. No library change needed.
  const viewPoints = useMemo(
    () => view === "gross" ? points.map((p) => ({ ...p, net: p.gross })) : points,
    [points, view],
  );
  const scaled = useMemo(
    () => (deferVisual ? [] : scaleSeries(viewPoints, WIDTH, HEIGHT, PADDING)),
    [viewPoints, deferVisual],
  );
  const render = useMemo(
    () => (value: bigint) => formatAmount(value, meta, meta.decimals),
    [meta, formatAmount],
  );
  const baseSummary = describeSeries(viewPoints, size, render);
  const summary = view === "gross"
    ? baseSummary.replace("Net revenue", "Gross revenue")
    : baseSummary;
  const allZero = points.length > 0 && (view === "gross" ? totalGross(points) : totalNet(points)) === 0n;

  // At most five labels on the axis: one per pixel column would be unreadable
  // and a screen reader would announce every one of them.
  const labelStride = Math.max(1, Math.ceil(points.length / 5));

  return (
    <div className="space-y-3">
      <div
        className="flex rounded-lg border border-edge bg-surface/30 self-start"
        role="group"
        aria-label={tr("Revenue view")}
      >
        <button
          type="button"
          className={`px-3 py-1 text-xs rounded-s-md ${view === "net" ? "bg-accent text-white" : "text-muted hover:text-fg"}`}
          aria-pressed={view === "net"}
          onClick={() => setView("net")}
        >
          {tr("Net (after fees)")}
        </button>
        <button
          type="button"
          className={`px-3 py-1 text-xs rounded-e-md ${view === "gross" ? "bg-accent text-white" : "text-muted hover:text-fg"}`}
          aria-pressed={view === "gross"}
          onClick={() => setView("gross")}
        >
          {tr("Gross")}
        </button>
      </div>
      {deferVisual ? (
        <div
          role="region"
          aria-label={summary}
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-edge bg-fg/5 p-3 text-xs text-muted"
        >
          <span>{tr("Chart graphic paused to save data. The summary and table below remain available.")}</span>
          <button
            type="button"
            className="btn-ghost text-xs"
            aria-expanded={showVisual}
            onClick={() => setShowVisual(true)}
          >
            {tr("Show chart")}
          </button>
        </div>
      ) : (
        <>
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className={`h-44 w-full ${reducedMotion ? "transition-none" : ""}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={summary}
          >
            <line
              x1={0}
              x2={WIDTH}
              y1={HEIGHT - PADDING}
              y2={HEIGHT - PADDING}
              className="stroke-edge"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
            {scaled.length > 0 && (
              <polyline
                points={toPolyline(scaled)}
                fill="none"
                // Painted from the theme's --chart-1 CSS variable, so a manual
                // light/dark switch repaints the line without a re-render.
                style={{ stroke: chartColor(0) }}
                className={`stroke-accent ${reducedMotion ? "transition-none" : "transition-[stroke] duration-200"}`}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {scaled.length > 0 && (
            <div className="flex justify-between text-xs text-muted" aria-hidden="true">
              {points.map((p, i) =>
                i % labelStride === 0 || i === points.length - 1 ? (
                  <span key={p.start}>{formatBucketLabel(p.start)}</span>
                ) : null,
              )}
            </div>
          )}
        </>
      )}

      {allZero && (
        <p className="text-sm text-muted">{tr("No charges settled in this period, so there is nothing to plot. The table below still lists every bucket.")}</p>
      )}

      <details className="text-sm">
        <summary className={`cursor-pointer text-muted hover:text-fg ${reducedMotion ? "transition-none" : "transition-colors"}`}>{tr("Show revenue as a table")}</summary>
        <div className="mt-3 overflow-x-auto" id={tableId}>
          <table className="w-full text-start text-sm">
            <caption className="sr-only">{summary}</caption>
            <thead>
              <tr className="border-b border-edge text-xs uppercase tracking-wide text-muted">
                <th scope="col" className="py-1.5 pe-3 font-medium">
                  {size === "week" ?tr("Week of") :tr("Day")}
                </th>
                <th scope="col" className="py-1.5 pe-3 text-end font-medium">{tr("Charged")}</th>
                <th scope="col" className="py-1.5 pe-3 text-end font-medium">{tr("Fee")}</th>
                <th scope="col" className="py-1.5 text-end font-medium">{tr("You received")}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {points.map((p) => (
                <tr key={p.start} className="border-b border-edge/60 last:border-0">
                  <th scope="row" className="py-1.5 pe-3 font-normal" title={bucketTitle(p.start, size)}>
                    {formatBucketLabel(p.start)}
                  </th>
                  <td className="py-1.5 pe-3 text-end"><Money amount={p.gross} meta={meta} /></td>
                  <td className="py-1.5 pe-3 text-end text-muted"><Money amount={p.fee} meta={meta} /></td>
                  <td className="py-1.5 text-end"><Money amount={p.net} meta={meta} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-edge font-medium">
                <th scope="row" className="py-1.5 pe-3 text-start font-medium">{tr("Total")}</th>
                <td className="sr-only" colSpan={2} />
                <td className="py-1.5 text-end"><Money amount={view === "gross" ? totalGross(points) : totalNet(points)} meta={meta} /></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </details>
    </div>
  );
}