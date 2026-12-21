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
  if (rate >= 80) return "bg-emerald-500 text-white";
  if (rate >= 60) return "bg-emerald-300 text-zinc-900";
  if (rate >= 40) return "bg-amber-300 text-zinc-900";
  if (rate >= 20) return "bg-orange-400 text-white";
  return "bg-red-500 text-white";
}

export function CohortRetentionChart({ data }: CohortRetentionChartProps) {
  const { t: tr } = useI18n();

  const maxMonths = Math.max(0, ...data.map((d) => d.retention.length));
  const monthsHeader = Array.from({ length: maxMonths }, (_, i) => i);

  return (
    <div className="overflow-x-auto my-6 border border-zinc-200 dark:border-zinc-800 rounded-lg">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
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
            <tr key={row.cohort} className="border-b border-zinc-100 dark:border-zinc-800 last:border-0">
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
                      <span className="text-zinc-400">-</span>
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
