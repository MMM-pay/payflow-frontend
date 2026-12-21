"use client";

import React from "react";
import { useI18n } from "@/i18n/provider";

export interface CohortData {
  cohort: string;
  retention: number[];
}

interface CohortRetentionChartProps {
  data: CohortData[];
}

function getColor(rate: number): string {
  if (rate >= 80) return "bg-emerald-600 text-white";
  if (rate >= 60) return "bg-emerald-400 text-ink";
  if (rate >= 40) return "bg-amber-400 text-ink";
  if (rate >= 20) return "bg-orange-500 text-white";
  return "bg-danger text-white";
}

export function CohortRetentionChart({ data }: CohortRetentionChartProps) {
  const { t: tr } = useI18n();

  const maxMonths = Math.max(0, ...data.map((d) => d.retention.length));
  const monthsHeader = Array.from({ length: maxMonths }, (_, i) => i);

  return (
    <div className="overflow-x-auto my-6 border border-edge rounded-lg">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-edge bg-fg/[0.02]">
            <th scope="col" className="p-3 font-semibold">{tr("Signup Cohort")}</th>
            {monthsHeader.map((m) => (
              <th key={m} scope="col" className="p-3 font-semibold text-center">
                {m === 0 ? tr("Month 0") : tr("Month {0}", { 0: m })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.cohort} className="border-b border-edge/60 last:border-0">
              <td className="p-3 font-medium whitespace-nowrap">
                {row.cohort}
              </td>
              {monthsHeader.map((m) => {
                const rate = row.retention[m];
                const hasData = rate !== undefined && !isNaN(rate);
                return (
                  <td key={m} className="p-2 text-center">
                    {hasData ? (
                      <div
                        className={`inline-block w-full py-1.5 px-2 rounded font-mono font-medium ${getColor(rate)}`}
                      >
                        {rate}%
                      </div>
                    ) : (
                      <span className="text-muted">-</span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
