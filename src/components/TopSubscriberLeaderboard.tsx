"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { api, type ApiTopSubscriber } from "@/lib/api";
import { AddressLink, Empty, Panel, SkeletonRows } from "./ui";
import { CopyButton } from "./CopyButton";
import { Money } from "./Money";

type LeaderboardState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "data"; rows: ApiTopSubscriber[] };

interface TopSubscriberLeaderboardProps {
  merchant: string;
  /** Symbol and decimals for the merchant's primary token. */
  symbol: string;
  decimals: number;
}

export function TopSubscriberLeaderboard({
  merchant,
  symbol,
  decimals,
}: TopSubscriberLeaderboardProps) {
  const { t: tr, formatDate } = useI18n();
  const [state, setState] = useState<LeaderboardState>({ status: "loading" });

  useEffect(() => {
    let live = true;
    api.merchantAnalytics(merchant).then((res) => {
      if (!live) return;
      if (!res || !Array.isArray(res.top_subscribers)) {
        setState({ status: "unavailable" });
        return;
      }
      setState({ status: "data", rows: res.top_subscribers });
    }).catch(() => {
      if (live) setState({ status: "unavailable" });
    });
    return () => { live = false; };
  }, [merchant]);

  return (
    <Panel
      title={tr("Top subscribers")}
      subtitle={tr("Your top 10 subscribers ranked by total amount paid.")}
    >
      {state.status === "loading" ? (
        <SkeletonRows rows={3} label={tr("Loading top subscribers")} />
      ) : state.status === "unavailable" ? (
        <Empty>{tr("Top subscriber data comes from the payflow indexer analytics endpoint, which is not reachable here.")}</Empty>
      ) : state.rows.length === 0 ? (
        <Empty>{tr("No subscribers yet.")}</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-edge">
                <th className="py-2 pr-4 font-medium">{tr("Rank")}</th>
                <th className="py-2 pr-4 font-medium">{tr("Subscriber")}</th>
                <th className="py-2 pr-4 font-medium text-right">{tr("Lifetime value")}</th>
                <th className="py-2 pr-4 font-medium text-right">{tr("Plans")}</th>
                <th className="py-2 font-medium">{tr("Since")}</th>
              </tr>
            </thead>
            <tbody>
              {state.rows.map((row) => (
                <tr key={row.subscriber} className="border-b border-edge/50 last:border-0">
                  <td className="py-2 pr-4 tabular-nums">{row.rank}</td>
                  <td className="py-2 pr-4">
                    <span className="inline-flex items-center gap-1">
                      <AddressLink value={row.subscriber} />
                      <CopyButton value={row.subscriber} label={tr("Copy address")} />
                    </span>
                  </td>
                  <td className="py-2 pr-4 text-right">
                    <Money
                      amount={BigInt(row.lifetime_value)}
                      meta={{ symbol, decimals }}
                    />
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">{row.plan_count}</td>
                  <td className="py-2 text-muted">
                    {formatDate(row.since)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
