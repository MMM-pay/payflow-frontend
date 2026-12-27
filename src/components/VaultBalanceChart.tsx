"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/provider";
import type { TokenMeta } from "@/lib/format";
import type { VaultBalancePoint } from "@/lib/vault";

const WIDTH = 640;
const HEIGHT = 180;
const PADDING = 10;

export function VaultBalanceChart({
  points,
  meta,
}: {
  points: VaultBalancePoint[];
  meta: TokenMeta;
}) {
  const { formatAmount, t: tr } = useI18n();

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const { scaled } = useMemo(() => {
    if (points.length === 0) return { scaled: [] };
    let min = points[0]!.balance;
    let max = points[0]!.balance;
    for (const p of points) {
      if (p.balance < min) min = p.balance;
      if (p.balance > max) max = p.balance;
    }
    const range = max - min;
    const innerWidth = WIDTH - PADDING * 2;
    const innerHeight = HEIGHT - PADDING * 2;

    const result = points.map((p, i) => {
      const x = points.length === 1
        ? WIDTH / 2
        : PADDING + (i / (points.length - 1)) * innerWidth;
      let y = HEIGHT - PADDING;
      if (range > 0n) {
        const proportion = Number(p.balance - min) / Number(range);
        y = HEIGHT - PADDING - proportion * innerHeight;
      }
      return { x, y, point: p };
    });
    return { scaled: result };
  }, [points]);

  const polylinePoints = scaled.map((s) => `${s.x},${s.y}`).join(" ");

  return (
    <div className="space-y-3">
      <div className="relative">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="h-44 w-full"
          preserveAspectRatio="none"
          role="img"
          aria-label={tr("Vault balance over the last 30 days")}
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
              points={polylinePoints}
              fill="none"
              className="stroke-[var(--chart-1)]"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {scaled.map((s, index) => (
            <circle
              key={s.point.timestamp + "-" + index}
              cx={s.x}
              cy={s.y}
              r={hoveredIndex === index ? 5 : 3}
              className="fill-[var(--chart-1)] cursor-pointer"
              onMouseEnter={() => setHoveredIndex(index)}
              onMouseLeave={() => setHoveredIndex(null)}
            />
          ))}
        </svg>

        {hoveredIndex !== null && scaled[hoveredIndex] && (
          <div
            className="absolute z-10 rounded border border-edge bg-ink p-2 text-xs shadow-md pointer-events-none"
            style={{
              left: `${(scaled[hoveredIndex]!.x / WIDTH) * 100}%`,
              top: `${(scaled[hoveredIndex]!.y / HEIGHT) * 100}%`,
              transform: "translate(-50%, -120%)",
            }}
          >
            <p className="font-semibold text-fg">
              {scaled[hoveredIndex]!.point.label}
            </p>
            <p className="text-muted">
              {formatAmount(scaled[hoveredIndex]!.point.balance, meta)}
            </p>
            <p className="text-[10px] text-muted">
              {new Date(scaled[hoveredIndex]!.point.timestamp).toLocaleString()}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted">
        <span>{tr("30 days ago")}</span>
        <span>{tr("Today")}</span>
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-muted hover:text-fg">
          {tr("Show vault balance history as a table")}
        </summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b border-edge text-xs uppercase tracking-wide text-muted">
                <th scope="col" className="py-1.5 pe-3 font-medium">
                  {tr("Date")}
                </th>
                <th scope="col" className="py-1.5 pe-3 font-medium">
                  {tr("Event")}
                </th>
                <th scope="col" className="py-1.5 font-medium text-end">
                  {tr("Balance")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {points.map((p, idx) => (
                <tr key={p.timestamp + "-" + idx}>
                  <td className="py-2 pe-3 tabular-nums text-muted">
                    {new Date(p.timestamp).toLocaleDateString()}
                  </td>
                  <td className="py-2 pe-3 text-fg">{p.label}</td>
                  <td className="py-2 tabular-nums text-end font-medium">
                    {formatAmount(p.balance, meta)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
