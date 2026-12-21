"use client";

import React, { useState } from "react";
import { useI18n } from "@/i18n/provider";
import { Money } from "@/components/Money";
import { metaFor, useTokenMetas } from "@/lib/token";
import { trialSeconds } from "@/lib/trial";
import type { TokenMeta } from "@/lib/format";

interface PlanPreviewProps {
  name: string;
  amount: string;
  token: string;
  period: number;
  trialDays?: string;
  maxSubscribers?: string;
}

export function PlanPreview({
  name,
  amount,
  token,
  period,
  trialDays = "0",
  maxSubscribers = "0",
}: PlanPreviewProps) {
  const { t: tr, formatPeriod, formatTrialLength } = useI18n();
  const tokenMetas = useTokenMetas([token]);
  const meta = metaFor(tokenMetas, token);
  const [viewMode, setViewMode] = useState<"desktop" | "mobile">("desktop");

  const trialSecs = trialSeconds({ trial: Number(trialDays) * 86400 } as any);

  return (
    <div className="rounded-lg border border-edge bg-card p-4">
      <div className="flex items-center justify-between border-b border-edge pb-3 mb-3">
        <h3 className="text-sm font-medium text-fg">{tr("Live Preview")}</h3>
        <div className="flex items-center gap-1 rounded bg-fg/5 p-1 text-xs">
          <button
            type="button"
            onClick={() => setViewMode("desktop")}
            className={`rounded px-2 py-1 transition-colors ${viewMode === "desktop" ? "bg-accent text-white font-medium" : "text-muted hover:text-fg"}`}
          >
            {tr("Desktop")}
          </button>
          <button
            type="button"
            onClick={() => setViewMode("mobile")}
            className={`rounded px-2 py-1 transition-colors ${viewMode === "mobile" ? "bg-accent text-white font-medium" : "text-muted hover:text-fg"}`}
          >
            {tr("Mobile")}
          </button>
        </div>
      </div>

      <div className="flex justify-center overflow-x-auto py-2">
        <div
          className={`transition-all duration-300 border border-edge rounded-xl shadow-sm bg-bg overflow-hidden ${
            viewMode === "mobile" ? "w-[320px]" : "w-full max-w-md"
          }`}
        >
          <iframe
            title={tr("Plan subscribe page live preview")}
            className="w-full h-[380px] border-0"
            srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8"><style>
              body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 0; padding: 16px; color: #111827; background: #ffffff; }
              .card { border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px; box-shadow: 0 1px 2px 0 rgba(0,0,0,0.05); }
              .title { font-size: 1.125rem; font-weight: 600; margin: 0 0 8px 0; }
              .price { font-size: 1.5rem; font-weight: 700; margin: 12px 0; color: #2563eb; }
              .badge { display: inline-block; background: #eff6ff; color: #1d4ed8; font-size: 0.75rem; font-weight: 500; padding: 2px 8px; border-radius: 9999px; margin-bottom: 8px; }
              .meta { font-size: 0.875rem; color: #4b5563; margin-top: 8px; }
              .btn { display: block; width: 100%; text-align: center; background: #2563eb; color: #ffffff; font-weight: 500; padding: 10px; border-radius: 8px; border: none; margin-top: 16px; cursor: pointer; }
            </style></head><body>
              <div class="card">
                <div class="badge">${formatPeriod(period)}</div>
                <h2 class="title">${name || "Untitled Plan"}</h2>
                <div class="price">${amount || "0"} ${meta.symbol}</div>
                <div class="meta">${Number(trialDays) > 0 ? "Includes " + Number(trialDays) + " day trial" : "Starts immediately"}</div>
                <div class="meta">${Number(maxSubscribers) > 0 ? maxSubscribers + " seats max" : "Unlimited seats"}</div>
                <button class="btn">Subscribe</button>
              </div>
            </body></html>`}
          />
        </div>
      </div>
    </div>
  );
}
