"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { Empty, Notice, Panel, SkeletonRows } from "@/components/ui";
import { Money } from "@/components/Money";
import { metaFor } from "@/lib/token";
import { shortAddress, type TokenMeta } from "@/lib/format";
import {
  buildUpcomingCharges,
  groupUpcomingChargesByDay,
  summarizeUpcomingCharges,
  UPCOMING_CHARGES_WINDOW_DAYS,
} from "@/lib/upcoming-charges";
import type { ApiMandate, ApiPlan } from "@/lib/api";
import { buildUpcomingChargesCalendar, CALENDAR_FILENAME } from "@/lib/calendar";

/**
 * A calendar-style list of expected charges across the merchant's mandates.
 *
 * The data comes from the same mandate list the dashboard already loaded, so
 * it works with the indexer and in contract-only mode. Loading, empty, error
 * and populated states each have their own rendering, and the list is grouped
 * by UTC day so a merchant can see what is due in the coming period.
 */
export function UpcomingChargesPanel({
  mandates,
  plans,
  metas,
  fallbackToken,
  windowDays = UPCOMING_CHARGES_WINDOW_DAYS,
  now,
}: {
  /** Mandates from the merchant dashboard, or null while loading. */
  mandates: ApiMandate[] | null;
  plans: ApiPlan[] | null;
  metas: Map<string, TokenMeta>;
  /** Token used when a mandate row does not name its own token. */
  fallbackToken: string;
  /** Look-ahead window in days. */
  windowDays?: number;
  /** Unix seconds; injectable for deterministic tests. */
  now?: number;
}) {
  const { t: tr, formatDate, formatNumber } = useI18n();
  const [calendarError, setCalendarError] = useState<string | null>(null);

  const result = useMemo(() => {
    if (mandates === null) return null;
    try {
      const clock = now ?? Math.floor(Date.now() / 1000);
      const charges = buildUpcomingCharges(mandates, plans ?? [], {
        now: clock,
        windowDays,
        fallbackToken,
      });
      return {
        ok: true as const,
        charges,
        groups: groupUpcomingChargesByDay(charges),
        totals: summarizeUpcomingCharges(charges),
      };
    } catch {
      return { ok: false as const };
    }
  }, [mandates, plans, fallbackToken, windowDays, now]);

  function downloadCalendar() {
    if (!mandates) return;
    setCalendarError(null);
    try {
      const calendar = buildUpcomingChargesCalendar(
        mandates,
        now === undefined ? {} : { now },
      );
      const blob = new Blob([calendar], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = CALENDAR_FILENAME;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      setCalendarError(tr("Could not build the calendar file."));
    }
  }

  const charges = result?.ok ? result.charges : [];
  const hasCharges = result?.ok === true && charges.length > 0;

  return (
    <Panel
      title={tr("Upcoming charges")}
      subtitle={tr("Expected charges across your active mandates in the next 30 days.")}
      actions={
        hasCharges ? (
          <button type="button" className="btn-ghost" onClick={downloadCalendar}>
            {tr("Add to calendar")}
          </button>
        ) : undefined
      }
    >
      {calendarError && (
        <div className="mb-3">
          <Notice tone="error">{calendarError}</Notice>
        </div>
      )}
      {mandates === null ? (
        <SkeletonRows rows={3} label={tr("Loading upcoming charges")} />
      ) : result && !result.ok ? (
        <Notice tone="error">{tr("Could not build the upcoming charges list.")}</Notice>
      ) : !hasCharges ? (
        <Empty title={tr("No upcoming charges")}>
          {tr("Active mandates that are due in the next 30 days will appear here.")}
        </Empty>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
            <span className="text-muted">
              {tr("{0} expected charges", { "0": formatNumber(charges.length) })}
            </span>
            {result?.ok &&
              result.totals.map((entry) => (
                <span key={entry.token} className="text-muted">
                  {tr("Expected total")}{" "}
                  <strong className="font-medium text-fg">
                    <Money amount={entry.total} meta={metaFor(metas, entry.token)} />
                  </strong>
                </span>
              ))}
          </div>
          <ol
            className="space-y-4"
            aria-label={tr("Expected charges calendar")}
          >
            {result?.ok &&
              result.groups.map((group) => (
                <li key={group.day}>
                  <h3 className="border-b border-edge pb-1 text-sm font-semibold">
                    <time dateTime={group.day}>{formatDate(group.date)}</time>
                  </h3>
                  <ul className="mt-2 space-y-2">
                    {group.charges.map((charge) => (
                      <li
                        key={charge.key}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-edge p-3 text-sm"
                      >
                        <div className="min-w-0">
                          <div className="font-medium">
                            {`${charge.planName} #${charge.mandateId}`}
                          </div>
                          <div className="text-xs text-muted">
                            {tr("Subscriber")}{" "}
                            <span className="mono" title={charge.subscriber}>
                              {shortAddress(charge.subscriber)}
                            </span>{" "}
                            ·{" "}
                            <time dateTime={new Date(charge.due * 1000).toISOString()}>
                              {new Date(charge.due * 1000).toISOString().slice(11, 16)} UTC
                            </time>
                          </div>
                        </div>
                        <Money
                          amount={charge.amount}
                          meta={metaFor(metas, charge.token)}
                        />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
          </ol>
        </>
      )}
    </Panel>
  );
}
