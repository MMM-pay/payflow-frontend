"use client";

import { useI18n } from "@/i18n/provider";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, type ProtocolStats, type RecentCharge } from "@/lib/api";
import { chainProtocolStats } from "@/lib/chain";
import { config } from "@/lib/config";
import { useNetwork } from "@/lib/network";
import { AddressLink, Panel, Stat, TxLink } from "@/components/ui";
import { Money } from "@/components/Money";
import { SubscriberGuide } from "@/components/SubscriberGuide";
import { SectionErrorBoundary } from "@/components/SectionErrorBoundary";
import { shortAddress, XLM, type TokenMeta } from "@/lib/format";
import { loadTokenMeta } from "@/lib/token";
import { routes } from "@/lib/routes";

/** Users who ask for reduced motion, and environments without matchMedia, get the final number at once. */
function prefersReducedMotion(): boolean {
  return typeof window === "undefined" || typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Ticks a counter up to its value, and from the previous value when a live update lands. */
function AnimatedStat({ value, duration = 1000 }: { value: number; duration?: number }) {
  const { formatNumber } = useI18n();
  const [displayValue, setDisplayValue] = useState<number>(() => (prefersReducedMotion() ? value : 0));
  const shown = useRef(displayValue);

  useEffect(() => {
    if (prefersReducedMotion()) {
      shown.current = value;
      setDisplayValue(value);
      return;
    }
    const from = shown.current;
    let frame = 0;
    let start: number | null = null;
    const step = (timestamp: number) => {
      if (start === null) start = timestamp;
      const progress = Math.min((timestamp - start) / duration, 1);
      const current = progress < 1 ? Math.floor(from + progress * (value - from)) : value;
      shown.current = current;
      setDisplayValue(current);
      if (progress < 1) frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [value, duration]);

  return <>{formatNumber(displayValue)}</>;
}
export default function HomePage() {
  const { t: tr, formatAmount, formatDate } = useI18n();
  const [stats, setStats] = useState<ProtocolStats | null>(null);
  const [contractPlanCount, setContractPlanCount] = useState<number | null>(null);
  const [recentCharges, setRecentCharges] = useState<RecentCharge[] | null>(null);
  const [tokenMeta, setTokenMeta] = useState<TokenMeta>(XLM);
  const [loaded, setLoaded] = useState(false);
  const { network } = useNetwork();

  useEffect(() => {
    const load = async () => {
      // Fetches GET /v1/stats on mount via api.stats()
      const [s, r] = await Promise.allSettled([api.stats(), api.recentCharges(10)]);
      const statsValue = s.status === "fulfilled" ? s.value : null;
      if (statsValue) {
        setStats(statsValue);
      } else {
        // Only read contract counters when the indexer API is unreachable (no extra RPC when API works!)
        try {
          const chainStats = await chainProtocolStats(config.readSource);
          setContractPlanCount(chainStats.plans);
        } catch {
          // Keep blank if contract read fails
        }
      }
      if (r.status === "fulfilled" && r.value) setRecentCharges(r.value.charges);
      setLoaded(true);
    };
    void load();
  }, []);

  useEffect(() => {
    if (!recentCharges?.length) return;

    let active = true;
    void loadTokenMeta(config.contracts.token).then((meta) => {
      if (active) setTokenMeta(meta);
    });
    return () => {
      active = false;
    };
  }, [recentCharges]);

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{tr("Recurring payments that Stellar could not do before.")}</h1>
        <p className="max-w-2xl text-muted">{tr("Stellar payments are push-only: the account holding the funds must sign every transfer. That makes one-off payments simple and subscriptions impossible without custody. Payflow adds the missing primitive — a bounded, revocable")}{" "}
          <strong className="text-soft">{tr("mandate")}</strong>{" "}{tr("the subscriber signs once.")}</p>
      </section>

      <section aria-labelledby="home-choose-role" className="space-y-3">
        <h2 id="home-choose-role" className="text-lg font-semibold">{tr("Choose how you want to use Payflow")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Link
            href={routes.subscribe()}
            className="panel block space-y-1 transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <h3 className="text-base font-semibold">{tr("I want to subscribe")}</h3>
            <p className="text-sm text-muted">{tr("Browse plans and pay on your schedule — you approve each subscription once.")}</p>
            <span className="block text-sm font-medium text-accent">{tr("Browse plans")} →</span>
          </Link>
          <Link
            href={routes.merchant()}
            className="panel block space-y-1 transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <h3 className="text-base font-semibold">{tr("I want to charge customers")}</h3>
            <p className="text-sm text-muted">{tr("Publish a plan and collect recurring payments straight to your wallet.")}</p>
            <span className="block text-sm font-medium text-accent">{tr("Open the merchant dashboard")} →</span>
          </Link>
        </div>
      </section>

      <SectionErrorBoundary>
      <SubscriberGuide />
      </SectionErrorBoundary>

      <SectionErrorBoundary>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label={tr("Plans")}
          value={loaded ? (stats?.plans !== undefined ? <AnimatedStat value={stats.plans} /> : (contractPlanCount !== null ? <AnimatedStat value={contractPlanCount} /> : "—")) : "…"}
          {...(!stats && contractPlanCount !== null ? { hint: tr("from contract") } : {})}
        />
        <Stat
          label={tr("Mandates")}
          value={loaded ? (stats?.mandates !== undefined ? <AnimatedStat value={stats.mandates} /> : "—") : "…"}
          {...(!stats ? { hint: tr("needs indexer") } : {})}
        />
        <Stat
          label={tr("Active")}
          value={loaded ? (stats?.activeMandates !== undefined ? <AnimatedStat value={stats.activeMandates} /> : "—") : "…"}
          hint={stats ? tr("currently billable") : tr("needs indexer")}
        />
        <Stat
          label={tr("Charges settled")}
          value={loaded ? (stats?.charges !== undefined ? <AnimatedStat value={stats.charges} /> : "—") : "…"}
          hint={stats ? tr("ledger {0}", { "0": String(stats.lastIndexedLedger) }) : tr("needs indexer")}
        />
      </section>

      {loaded && !stats && (
        <p className="text-sm text-muted">{tr("The indexer is unreachable, so historical activity counters require the indexer.")}{contractPlanCount !== null ?tr(" Plan count is loaded directly from contract state.") : ""}
        </p>
      )}

      {recentCharges !== null && recentCharges.length > 0 && (
        <Panel title={tr("Recent activity")} subtitle={tr("Latest charges settled across the protocol")}>
          <div className="space-y-2">
            {recentCharges.map((charge) => (
              <div
                key={charge.tx_hash}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-edge p-3"
              >
                <div className="flex items-center gap-3 text-sm">
                  <span className="font-medium">{charge.plan_name ||tr("Plan #{0}", { "0": charge.plan_id })}</span>
                  <span className="mono text-xs text-muted">{tr("tx")}</span>
                  <TxLink hash={charge.tx_hash} />
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
                  <span className="tabular-nums font-medium text-fg">
                    <Money amount={charge.amount} meta={tokenMeta} />
                  </span>
                  <time dateTime={new Date(charge.timestamp * 1000).toISOString()}>
                    {formatDate(charge.timestamp)}
                  </time>
                  <span className="mono truncate max-w-[10rem]">
                    {shortAddress(charge.tx_hash, 6)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      </SectionErrorBoundary>

      <SectionErrorBoundary>
      <Panel
        title={tr("Deployed contracts")}
        subtitle={tr(`Stellar ${network.label.toLowerCase()}`)}
      >
        <dl className="space-y-3 text-sm">
          {[
            ["Plan registry", network.contracts.planRegistry],
            ["Vault", network.contracts.vault],
            ["Subscription", network.contracts.subscription],
          ].map(([label, id]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-muted">{typeof label === "string" ? tr(label) : label}</dt>
              <dd>
                {id ? (
                  <AddressLink value={id} kind="contract" base={network.explorerBase} />
                ) : (
                  <span className="text-muted">{tr("not configured")}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>
      </SectionErrorBoundary>
    </div>
  );
}
