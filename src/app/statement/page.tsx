"use client";

import { Suspense, startTransition, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useI18n } from "@/i18n/provider";
import { api } from "@/lib/api";
import { parseMerchantChurn } from "@/lib/churn";
import { parseRevenue } from "@/lib/revenue";
import {
  buildMonthlyStatement,
  currentStatementMonth,
  parseStatementMonth,
  statementMonthLabel,
  statementMonthRange,
  type MonthlyStatement,
} from "@/lib/statement";
import { baseAccountAddress, formatDate } from "@/lib/format";
import { config } from "@/lib/config";
import { useWallet } from "@/lib/wallet";
import { useTokenMetas, metaFor } from "@/lib/token";
import { Money } from "@/components/Money";
import { Notice, Panel, SkeletonRows, Stat } from "@/components/ui";

type StatementState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "error" }
  | { status: "data"; statement: MonthlyStatement };

function StatementInner() {
  const { t: tr, formatNumber } = useI18n();
  const searchParams = useSearchParams();
  const { address, connect, connecting } = useWallet();
  const paramAddress = searchParams?.get("address");
  const targetAddress =
    (paramAddress ? baseAccountAddress(paramAddress) : null) ?? address ?? null;

  const initialMonth =
    parseStatementMonth(searchParams?.get("month")) ?? currentStatementMonth();
  const [month, setMonth] = useState(initialMonth);
  const [state, setState] = useState<StatementState>({ status: "loading" });
  const [reload, setReload] = useState(0);

  const metas = useTokenMetas([config.contracts.token]);
  const tokenMeta = metaFor(metas, config.contracts.token);

  useEffect(() => {
    if (!api.isConfigured() || !targetAddress) return;
    const range = statementMonthRange(month);
    if (!range) {
      startTransition(() => setState({ status: "error" }));
      return;
    }
    let live = true;
    startTransition(() => setState({ status: "loading" }));
    void (async () => {
      const [revenueBody, churnBody] = await Promise.all([
        api.merchantRevenue(targetAddress, {
          bucket: "day",
          from: range.from,
          to: range.to,
        }),
        api.merchantChurn(targetAddress),
      ]);
      if (!live) return;
      const revenue = revenueBody === null ? null : parseRevenue(revenueBody);
      const churn = churnBody === null ? null : parseMerchantChurn(churnBody, targetAddress);
      if (revenue === null || churn === null) {
        setState({ status: "unavailable" });
        return;
      }
      setState({
        status: "data",
        statement: buildMonthlyStatement({ month, revenue, churn }),
      });
    })();
    return () => {
      live = false;
    };
  }, [month, targetAddress, reload]);

  if (!api.isConfigured()) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">
          {tr("Monthly statement")}
        </h1>
        <Notice tone="info">
          {tr("Monthly statements require the payflow backend. Configure NEXT_PUBLIC_API_URL to enable this report; contract-only mode does not retain historical revenue and subscriber changes.")}
        </Notice>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight print:text-xl">
          {tr("Monthly statement")}
        </h1>
        <Link href="/merchant" className="btn-ghost print:hidden">
          {tr("Back to merchant dashboard")}
        </Link>
      </div>

      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <div className="min-w-[12rem]">
          <label className="label" htmlFor="statement-month">
            {tr("Month (UTC)")}
          </label>
          <input
            id="statement-month"
            className="input"
            type="month"
            value={month}
            onChange={(e) => {
              const next = parseStatementMonth(e.target.value);
              if (next) setMonth(next);
            }}
          />
        </div>
        <button
          type="button"
          className="btn-primary"
          disabled={state.status === "loading"}
          onClick={() => setReload((n) => n + 1)}
        >
          {tr("Refresh")}
        </button>
        <button
          type="button"
          className="btn-ghost"
          disabled={state.status !== "data"}
          onClick={() => window.print()}
        >
          {tr("Print statement")}
        </button>
      </div>

      {!targetAddress ? (
        <Panel title={tr("Merchant")}>
          <p className="text-sm text-muted">
            {tr("Connect the merchant wallet, or open this page with ?address=G…, to print a statement.")}
          </p>
          <button
            type="button"
            className="btn-primary mt-3"
            disabled={connecting}
            onClick={() => void connect()}
          >
            {connecting ? tr("Connecting…") : tr("Connect wallet")}
          </button>
        </Panel>
      ) : state.status === "loading" ? (
        <SkeletonRows rows={4} label={tr("Loading statement")} />
      ) : state.status === "unavailable" ? (
        <Notice tone="info">
          {tr("The payflow backend is not reachable or does not serve the revenue and churn reports needed for a statement.")}
        </Notice>
      ) : state.status === "error" ? (
        <Notice tone="error">
          {tr("The backend returned an incomplete or inconsistent statement, so it is hidden rather than shown as misleading figures.")}
        </Notice>
      ) : (
        <article
          aria-label={tr("Monthly statement for {0}", {
            "0": statementMonthLabel(state.statement.month),
          })}
          className="space-y-6 rounded-xl border border-edge bg-panel p-4 print:border-0 print:bg-transparent print:p-0"
        >
          <header className="space-y-1 border-b border-edge pb-4">
            <h2 className="text-xl font-semibold">
              {tr("Statement for {0}", { "0": statementMonthLabel(state.statement.month) })}
            </h2>
            <p className="text-sm text-muted">
              {tr("Merchant")}: <span className="font-mono break-all">{targetAddress}</span>
            </p>
            <p className="text-xs text-muted">
              {tr("Period")}: {formatDate(state.statement.from)} –{" "}
              {formatDate(state.statement.to - 1)} (UTC)
            </p>
          </header>

          <section aria-label={tr("Summary")}>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3">
              <Stat
                label={tr("Gross revenue")}
                value={<Money amount={state.statement.gross} meta={tokenMeta} digits={4} />}
              />
              <Stat
                label={tr("Protocol fees")}
                value={<Money amount={state.statement.fees} meta={tokenMeta} digits={4} />}
              />
              <Stat
                label={tr("Net revenue")}
                value={<Money amount={state.statement.net} meta={tokenMeta} digits={4} />}
              />
              <Stat
                label={tr("New subscribers")}
                value={
                  state.statement.newSubscribers === null
                    ? "—"
                    : formatNumber(state.statement.newSubscribers)
                }
              />
              <Stat
                label={tr("Lost subscribers")}
                value={
                  state.statement.lostSubscribers === null
                    ? "—"
                    : formatNumber(state.statement.lostSubscribers)
                }
              />
              <Stat
                label={tr("Net subscriber change")}
                value={
                  state.statement.netSubscriberChange === null
                    ? "—"
                    : formatNumber(state.statement.netSubscriberChange)
                }
              />
            </dl>
          </section>

          <section aria-label={tr("Daily revenue")} className="space-y-2">
            <h3 className="text-sm font-semibold">{tr("Daily revenue")}</h3>
            {state.statement.days.length === 0 ? (
              <p className="text-sm text-muted">{tr("No revenue recorded in this month.")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">
                    {tr("Daily gross, fee and net revenue for this month.")}
                  </caption>
                  <thead>
                    <tr className="border-b border-edge text-muted">
                      <th scope="col" className="py-2 pe-3 text-start font-medium">
                        {tr("Date")}
                      </th>
                      <th scope="col" className="py-2 pe-3 text-end font-medium">
                        {tr("Gross")}
                      </th>
                      <th scope="col" className="py-2 pe-3 text-end font-medium">
                        {tr("Fees")}
                      </th>
                      <th scope="col" className="py-2 text-end font-medium">
                        {tr("Net")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.statement.days.map((day) => (
                      <tr
                        key={day.start}
                        className="break-inside-avoid border-b border-edge last:border-0"
                      >
                        <th scope="row" className="py-1.5 pe-3 text-start font-normal">
                          {new Date(day.start * 1000).toISOString().slice(0, 10)}
                        </th>
                        <td className="py-1.5 pe-3 text-end tabular-nums">
                          <Money amount={day.gross} meta={tokenMeta} digits={4} />
                        </td>
                        <td className="py-1.5 pe-3 text-end tabular-nums">
                          <Money amount={day.fee} meta={tokenMeta} digits={4} />
                        </td>
                        <td className="py-1.5 text-end tabular-nums">
                          <Money amount={day.net} meta={tokenMeta} digits={4} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <footer className="border-t border-edge pt-3 text-xs text-muted">
            {tr("Amounts are shown in {0}. Figures come from the payflow backend revenue and churn reports.", {
              "0": tokenMeta.symbol,
            })}
          </footer>
        </article>
      )}
    </div>
  );
}

export default function StatementPage() {
  const { t: tr } = useI18n();
  return (
    <Suspense fallback={<SkeletonRows rows={3} label={tr("Loading statement")} />}>
      <StatementInner />
    </Suspense>
  );
}
