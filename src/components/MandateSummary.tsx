"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { copyToClipboard } from "@/lib/clipboard";
import {
  mandateSummaryFields,
  mandateSummaryText,
  type MandateSummaryFormatter,
  type MandateSummaryInput,
} from "@/lib/mandate-summary";
import type { TokenMeta } from "@/lib/format";

type CopyState = "idle" | "copied" | "error";

/**
 * The terms of a new subscription, with a plain-text copy for the subscriber's
 * records. The visible list and the clipboard text are built from the same
 * fields, so what is copied cannot drift from what was shown on screen.
 */
export function MandateSummary({
  input,
  meta,
}: {
  input: MandateSummaryInput;
  meta: TokenMeta;
}) {
  const {
    t: tr,
    formatAmount,
    formatPeriod,
    formatDate,
    formatFeeBps,
    formatTrialLength,
  } = useI18n();
  const headingId = useId();
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const formatter: MandateSummaryFormatter = {
    t: tr,
    amount: (raw) => formatAmount(raw, meta),
    period: (seconds) => formatPeriod(seconds),
    date: (seconds) => formatDate(seconds),
    feeRate: (bps) => formatFeeBps(bps),
    trialLength: (seconds) => formatTrialLength(seconds),
  };
  const fields = mandateSummaryFields(input, formatter);

  async function handleCopy() {
    const ok = await copyToClipboard(mandateSummaryText(input, formatter));
    setState(ok ? "copied" : "error");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 2_000 : 4_000);
  }

  const status =
    state === "copied"
      ? tr("Summary copied to clipboard")
      : state === "error"
        ? tr("Could not copy the summary")
        : "";

  return (
    <section
      aria-labelledby={headingId}
      className="mt-3 rounded-lg border border-edge bg-surface/50 p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={headingId} className="text-sm font-semibold">
            {tr("Subscription summary")}
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            {tr("Keep a plain-text copy of these mandate terms for your records.")}
          </p>
        </div>
        <button
          type="button"
          className="btn-ghost text-xs"
          onClick={() => void handleCopy()}
          aria-label={tr("Copy mandate summary")}
        >
          {state === "copied" ? tr("Copied!") : tr("Copy summary")}
        </button>
      </div>
      <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-[auto_1fr]">
        {fields.map((field) => (
          <div key={field.label} className="contents">
            <dt className="text-muted">{field.label}</dt>
            <dd className="break-words text-fg">{field.value}</dd>
          </div>
        ))}
      </dl>
      <p
        role="status"
        aria-live="polite"
        className={`mt-2 text-xs ${
          state === "error" ? "text-danger" : "text-accent"
        }`}
      >
        {status}
      </p>
    </section>
  );
}
