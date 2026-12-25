"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { api, type ApiUpcomingCharge } from "@/lib/api";
import { Empty, Panel, SkeletonRows } from "./ui";
import { Money } from "./Money";
import { formatUsdEstimate, formatUsdcEstimate, useXlmUsdPrice } from "@/lib/price";
import { useTokenMetas } from "@/lib/token";
import type { TokenMeta } from "@/lib/format";

type ForecastState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "data"; charges: ApiUpcomingCharge[] };

interface UpcomingChargesForecastProps {
  subscriber: string;
}

/** XLM fallback metadata used when a token contract is not in the loaded map. */
const XLM_META: TokenMeta = { symbol: "XLM", decimals: 7 };

function ChargeRow({ charge, metas }: { charge: ApiUpcomingCharge; metas: Map<string, TokenMeta> }) {
  const { t: tr, formatDate } = useI18n();
  const meta = metas.get(charge.token) ?? XLM_META;
  const { priceData: xlmPrice } = useXlmUsdPrice();
  const sym = meta.symbol.toUpperCase();
  let usd: string | null = null;
  try {
    if (sym === "USDC") {
      usd = formatUsdcEstimate(BigInt(charge.amount), meta.decimals);
    } else if (sym === "XLM" && xlmPrice) {
      usd = formatUsdEstimate(BigInt(charge.amount), xlmPrice.price, xlmPrice.decimals, meta.decimals);
    }
  } catch {
    usd = null;
  }

  return (
    <tr className="border-b border-edge/50 last:border-0">
      <td className="py-2 pr-4">{formatDate(charge.charge_date)}</td>
      <td className="py-2 pr-4 text-muted text-xs font-mono">#{charge.mandate_id}</td>
      <td className="py-2 pr-4">{charge.plan_name}</td>
      <td className="py-2 pr-4 text-right">
        {meta ? (
          <Money amount={BigInt(charge.amount)} meta={meta} />
        ) : (
          charge.amount
        )}
      </td>
      <td className="py-2 text-right text-muted text-xs">
        {usd ? <span aria-label={tr("Approximate USD")}>{usd}</span> : tr("—")}
      </td>
    </tr>
  );
}

export function UpcomingChargesForecast({ subscriber }: UpcomingChargesForecastProps) {
  const { t: tr } = useI18n();
  const [state, setState] = useState<ForecastState>({ status: "loading" });
  const tokens = state.status === "data"
    ? [...new Set(state.charges.map((c) => c.token))]
    : [];
  const metas = useTokenMetas(tokens);

  useEffect(() => {
    let live = true;
    api.subscriberUpcomingCharges(subscriber).then((res) => {
      if (!live) return;
      if (!res || !Array.isArray(res.charges)) {
        setState({ status: "unavailable" });
        return;
      }
      setState({ status: "data", charges: res.charges });
    }).catch(() => {
      if (live) setState({ status: "unavailable" });
    });
    return () => { live = false; };
  }, [subscriber]);

  return (
    <Panel
      title={tr("Upcoming charges")}
      subtitle={tr("Expected charges for the next 3 billing cycles across all active mandates.")}
    >
      {state.status === "loading" ? (
        <SkeletonRows rows={3} label={tr("Loading upcoming charges")} />
      ) : state.status === "unavailable" ? (
        <Empty>{tr("Upcoming charge forecasts come from the payflow indexer, which is not reachable here.")}</Empty>
      ) : state.charges.length === 0 ? (
        <Empty>{tr("No upcoming charges — you have no active mandates.")}</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-edge">
                <th className="py-2 pr-4 font-medium">{tr("Date")}</th>
                <th className="py-2 pr-4 font-medium">{tr("Mandate")}</th>
                <th className="py-2 pr-4 font-medium">{tr("Plan")}</th>
                <th className="py-2 pr-4 font-medium text-right">{tr("Amount")}</th>
                <th className="py-2 font-medium text-right">{tr("≈ USD")}</th>
              </tr>
            </thead>
            <tbody>
              {state.charges.map((charge, i) => (
                <ChargeRow key={`${charge.mandate_id}-${charge.charge_date}-${i}`} charge={charge} metas={metas} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
