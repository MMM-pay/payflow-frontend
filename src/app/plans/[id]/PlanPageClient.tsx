"use client";

import { useI18n } from "@/i18n/provider";

import { notFound } from "next/navigation";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, type ApiMandate, type ApiPlan } from "@/lib/api";
import { chainMandatesFor, chainPlans, planChargeRow, type PlanCharge } from "@/lib/chain";
import { takePlanDetail } from "@/lib/plan-prefetch";
import { planAvailability } from "@/lib/availability";
import { checkChargeLimit, subscribeReadiness } from "@/lib/subscribe-confirmation";
import { SIGNATURE_CANCELLED_MESSAGE } from "@/lib/signature-error";
import { config } from "@/lib/config";
// The SDK-backed contract module loads on demand, so the Stellar SDK
// stays out of this route's first-load bundle.
import { payflow } from "@/lib/lazy-payflow";
import { useWallet } from "@/lib/wallet";

import { AddressDisplay } from "@/components/AddressDisplay";
import { PayoutAddress } from "@/components/PayoutAddress";
import { AddressLink, Badge, Breadcrumbs, Empty, Notice, Panel, SkeletonPlanDetail, TimeAgo, TxLink } from "@/components/ui";
import { Money } from "@/components/Money";
import { InfoTip } from "@/components/Tooltip";
import { SignatureRejectedNotice } from "@/components/SignatureRejectedNotice";
import { cursorPage, TABLE_PAGE_SIZE } from "@/lib/pagination";
import { metaFor, useTokenMetas } from "@/lib/token";

const PaginationControl = lazy(() =>
  import("@/components/Pagination").then((module) => ({
    default: module.Pagination,
  })),
);

type ChargeRow = PlanCharge;

interface PlanPageClientProps {
  planId: string;
}

export function PlanPageClient({ planId }: PlanPageClientProps) {
  const { t: tr, formatPeriod, formatFeeBps, translateMessage, formatTokenValue, trialBadge } = useI18n();
  const { address, networkMismatch, signXdr } = useWallet();
  const wanted = Number(planId);
  const [plan, setPlan] = useState<ApiPlan | null>(null);
  const tokenMetas = useTokenMetas(plan ? [plan.token] : []);
  const [charges, setCharges] = useState<ChargeRow[]>([]);
  const [chargesCursor, setChargesCursor] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [direct, setDirect] = useState(false);
  const [maxCharges, setMaxCharges] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [retryLimit, setRetryLimit] = useState<number | null>(null);
  const [feeBps, setFeeBps] = useState<number | null>(null);
  const [feeUnavailable, setFeeUnavailable] = useState(false);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [activeMandatesCount, setActiveMandatesCount] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const visibleCharges = cursorPage(charges, chargesCursor);
  const walletState = useRef({ address, networkMismatch });
  // Mirrored in an effect: only the signing flow reads it (event handler /
  // async callback), never render.
  useEffect(() => {
    walletState.current = { address, networkMismatch };
  }, [address, networkMismatch]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    if (typeof payflow.feeBps !== "function") {
      setFeeUnavailable(true);
      return () => {
        active = false;
      };
    }
    void payflow.feeBps(config.readSource).then(
      (rate) => {
        if (active) setFeeBps(rate);
      },
      () => {
        if (active) setFeeUnavailable(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setCharges([]);
    if (!Number.isFinite(wanted)) {
      setLoading(false);
      return;
    }
    try {
      const detail = await takePlanDetail(wanted);
      setPlan(detail.plan);
      setDirect(detail.direct);
      setCharges(detail.charges);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [wanted]);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadActiveMandatesCount() {
    if (!plan) return;
    try {
      const res = await api.mandatesFor(plan.merchant);
      if (res) {
        const active = res.mandates.filter((m) => m.plan_id === plan.id && m.status === "Active");
        setActiveMandatesCount(active.length);
      } else {
        const fallback = await chainMandatesFor(config.readSource, plan.merchant);
        const active = fallback.filter((m) => m.plan_id === plan.id && m.status === "Active");
        setActiveMandatesCount(active.length);
      }
    } catch {
      setActiveMandatesCount(null);
    }
  }

  async function handleCancelAllMandates() {
    if (!plan || !address) return;
    if (networkMismatch) {
      setError(tr("Switch your wallet to the correct network first."));
      return;
    }
    setCancelling(true);
    setError(null);
    try {
      const ok = await api.cancelAllPlanMandates(address, plan.id);
      if (!ok) throw new Error(tr("Could not deactivate mandates."));
      setCancelModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCancelling(false);
    }
  }

  if (loading) {
    return <SkeletonPlanDetail label={tr("Loading plan")} />;
  }

  if (!plan) {
    notFound();
  }

  // `notFound()` terminates rendering when the plan is missing, so `plan` is
  // non-null from here on.
  const subscribePlanId = plan.id;
  const availability = planAvailability(plan, now);
  const unavailable = plan.active !== 1
    ? "This plan is closed to new subscriptions."
    : availability.reason;
  const tokenMeta = metaFor(tokenMetas, plan.token);
  const readiness = subscribeReadiness({
    address,
    networkMismatch,
    planReason: unavailable,
    maxCharges,
  });
  const chargeLimitCheck = readiness.chargeLimit;
  const reasonIds = [
    readiness.walletReason ? "plan-wallet-reason" : null,
    readiness.networkReason ? "plan-network-reason" : null,
    unavailable ? "plan-availability" : null,
    !chargeLimitCheck.ok ? "plan-charge-limit-error" : null,
  ].filter((id): id is string => id !== null);

  async function subscribe(limitOverride?: number) {
    if (!address) {
      setError(tr("Connect a wallet first."));
      return;
    }
    if (networkMismatch) {
      setError(tr("Switch your wallet to the correct network first."));
      return;
    }
    const blocked = unavailable || planAvailability(plan ?? {}).reason;
    if (blocked) {
      setError(blocked);
      return;
    }
    const check = checkChargeLimit(maxCharges);
    const limit = limitOverride ?? (check.ok ? check.limit : null);
    if (limit === null) {
      document.getElementById("plan-charge-limit")?.focus();
      return;
    }
    setRetryLimit(limit);
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const res = await api.plans();
      const plans = res ? res.plans : await chainPlans(address);
      const latest = plans.find((p) => p.id === subscribePlanId);
      if (!latest || latest.active !== 1) throw new Error(tr("This plan is no longer available."));
      setPlan(latest);
      const check = () => {
        if (walletState.current.address !== address || walletState.current.networkMismatch) {
          throw new Error(tr("Wallet changed. Check your wallet and try again."));
        }
        const reason = planAvailability(latest).reason;
        if (reason) throw new Error(reason);
      };
      check();
      const hash = await payflow.subscribe(address, async (xdr, description) => {
        check();
        return signXdr(xdr, description);
      }, subscribePlanId, latest.token || config.contracts.token, limit);
      setDone(hash);
      setRetryLimit(null);
      setMaxCharges("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Merchant", href: `/m/?address=${plan.merchant}` },
          { label: plan.name || tr("Plan #{0}", { "0": plan.id }) },
        ]}
      />
      {direct && (
        <Notice tone="info">{tr("Reading this plan directly from the contract — the indexer is not reachable, so charge history may be incomplete.")}</Notice>
      )}
      {error === SIGNATURE_CANCELLED_MESSAGE && retryLimit !== null ? (
        <SignatureRejectedNotice
          onRetry={() => {
            setError(null);
            void subscribe(retryLimit);
          }}
        />
      ) : error ? (
        <Notice tone="error" role="alert">{translateMessage(error)}</Notice>
      ) : null}
      {done && (
        <Notice tone="ok" role="status">{tr("Subscribed. Transaction")}{" "}<TxLink hash={done} />
        </Notice>
      )}

      <Panel title={plan.name ||tr("Plan #{0}", { "0": plan.id })}>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <span className="label">{tr("Price")}</span>
            <div className="text-2xl font-semibold tabular-nums">
              <Money amount={plan.amount} meta={tokenMeta} digits={4} />
            </div>
          </div>
          <div>
            <span className="label">{tr("Billing period")}</span>
            <div className="text-sm text-muted">{formatPeriod(plan.period)}</div>
          </div>
          <div>
            <span className="label">{tr("Payout address")}</span>
            <div className="text-sm text-muted">
              <PayoutAddress value={plan.merchant} />
            </div>
          </div>
          <div>
            <span className="label">{tr("Status")}</span>
            <Badge status={plan.active === 1 ? "Active" : "Paused"} />
          </div>
          {plan.max_subscribers !== undefined && plan.max_subscribers > 0 && (
            <div>
              <span className="label">{tr("Seats")}</span>
              <div className="text-sm text-muted">
                {availability.seats === null
                  ? tr("Count unavailable")
                  : tr(availability.seats === 1 ? "{0} seat left" : "{0} seats left", { "0": availability.seats })}
              </div>
            </div>
          )}
          {plan.available_until !== undefined && plan.available_until > 0 && (
            <div>
              <span className="label">{tr("Available until")}</span>
              <div className="text-sm text-muted"><TimeAgo value={plan.available_until} /></div>
            </div>
          )}
          {trialBadge(plan) && (
            <div>
              <span className="label">{tr("Free trial")}</span>
              <div className="text-sm text-muted">{trialBadge(plan)}</div>
            </div>
          )}
          <div>
            <div className="flex items-center gap-1">
              <span className="label">{tr("Protocol fee")}</span>
              <InfoTip label={tr("About the protocol fee")}>{tr("The protocol fee comes out of the merchant's payout. It is never added to what the subscriber pays.")}</InfoTip>
            </div>
            <div className="text-sm text-muted">
              {feeBps === null ? (feeUnavailable ? tr("Unavailable") : tr("Checking…")) : formatFeeBps(feeBps)}
            </div>
          </div>
        </div>
      </Panel>

      <Panel title={tr("Recent charges")}>
        {charges.length === 0 ? (
          <Empty
            title={tr("No charges yet")}
            action={<Link href="#plan-subscribe" className="btn-ghost">{tr("Subscribe to this plan")}</Link>}
          >
            {tr("No charges settled against this plan yet.")}
          </Empty>
        ) : (
          <>
            <div
              className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              role="region"
              aria-label={tr("Charge history table")}
              tabIndex={0}
            >
            <table className="w-full text-sm">
              <caption className="sr-only">{tr("Recent charges")}</caption>
              <thead>
                <tr>
                  <th scope="col" className="text-muted text-start">{tr("Mandate")}</th>
                  <th scope="col" className="text-muted text-start">{tr("Subscriber")}</th>
                  <th scope="col" className="text-muted text-right text-end">{tr("Amount")}</th>
                  <th scope="col" className="text-muted text-right text-end">{tr("Fee")}</th>
                  <th scope="col" className="text-muted text-right text-end">{tr("Net")}</th>
                  <th scope="col" className="text-muted text-start">{tr("Tx hash")}</th>
                  <th scope="col" className="text-muted text-end"><span className="sr-only">{tr("Receipt")}</span></th>
                </tr>
              </thead>
              <tbody>
                {visibleCharges.map((c) => (
                  <tr key={c.txHash} className="border-t border-edge">
                    <th scope="row" className="py-2 font-normal text-start">{c.mandateId}</th>
                    <td className="py-2">
                      <AddressDisplay value={c.subscriber} />
                    </td>
                    <td className="py-2 text-right text-end font-mono tabular-nums">{c.amount}{" "}{tokenMeta.symbol}</td>
                    <td className="py-2 text-right text-end font-mono tabular-nums">{c.fee}{" "}{tokenMeta.symbol}</td>
                    <td className="py-2 text-right text-end font-mono tabular-nums">{c.net}{" "}{tokenMeta.symbol}</td>
                    <td className="py-2">
                      <TxLink hash={c.txHash} />
                    </td>
                    <td className="py-2 text-right text-end">
                      <button
                        type="button"
                        className="btn-ghost text-xs"
                        onClick={() => void import("@/lib/receipt").then(({ downloadReceipt }) => downloadReceipt({
                          txHash: c.txHash,
                          mandateId: Number(c.mandateId),
                          date: new Date(c.ledger * 1000).toISOString(),
                          timestamp: c.ledger * 1000,
                          subscriber: c.subscriber,
                          merchant: plan.merchant,
                          gross: BigInt(Math.round(Number(c.amount) * 10**tokenMeta.decimals)),
                          fee: BigInt(Math.round(Number(c.fee) * 10**tokenMeta.decimals)),
                          net: BigInt(Math.round(Number(c.net) * 10**tokenMeta.decimals)),
                          tokenMeta,
                          chargeNumber: null,
                          totalCharges: null,
                          ledger: c.ledger,
                          period: plan.period,
                          planId: plan.id,
                          source: "api"
                        }))}
                      >
                        {tr("Download receipt")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {charges.length > TABLE_PAGE_SIZE && (
              <Suspense fallback={null}>
                <PaginationControl
                  cursor={chargesCursor}
                  limit={TABLE_PAGE_SIZE}
                  total={charges.length}
                  onCursorChange={setChargesCursor}
                />
              </Suspense>
            )}
          </>
        )}
      </Panel>

      <Panel id="plan-subscribe" title={tr("Subscribe to this plan")}>
        <p className="text-sm text-muted">{tr("Open a mandate against this plan. Fund your vault on the")}{" "}
          <Link href="/account" className="text-accent hover:underline">{tr("account page")}</Link>{" "}{tr("first, or charges will fail for lack of balance.")}</p>
        {unavailable && <p id="plan-availability" className="text-sm text-muted">{unavailable}</p>}
        {readiness.walletReason && (
          <p id="plan-wallet-reason" className="mt-1 text-xs text-muted">
            {tr(readiness.walletReason)}
          </p>
        )}
        {readiness.networkReason && (
          <p id="plan-network-reason" className="mt-1 text-xs text-muted">
            {tr(readiness.networkReason)}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <div className="max-[359px]:w-full max-[359px]:min-w-0 min-w-[12rem] flex-1">
            <label className="label" htmlFor="plan-charge-limit">{tr("Charge limit (0 = open-ended)")}</label>
            <input
              id="plan-charge-limit"
              className="input"
              inputMode="numeric"
              placeholder="0"
              value={maxCharges}
              onChange={(e) => setMaxCharges(e.target.value)}
              aria-invalid={!chargeLimitCheck.ok || undefined}
              aria-describedby={!chargeLimitCheck.ok ? "plan-charge-limit-error" : undefined}
              onKeyDown={(e) => {
                // Enter is the natural keyboard submit for the only field in
                // this form; without it a keyboard user must tab past it to
                // reach Subscribe.
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (!busy && readiness.ready) {
                  void subscribe();
                }
              }}
            />
            {!chargeLimitCheck.ok && (
              <p id="plan-charge-limit-error" role="alert" className="mt-1 text-sm text-danger">
                {translateMessage(chargeLimitCheck.message)}
              </p>
            )}
          </div>
          <button
            type="button"
            className="btn-primary"
            disabled={busy || !readiness.ready}
            aria-describedby={reasonIds.length > 0 ? reasonIds.join(" ") : undefined}
            onClick={() => void subscribe()}
          >
            {busy
              ?tr("Confirming…")
              : networkMismatch
                ?tr("Wrong network")
                : address
                  ?tr("Subscribe")
                  :tr("Connect wallet")}
          </button>
        </div>
      </Panel>

      {plan.merchant && address && plan.merchant.toLowerCase() === address.toLowerCase() && (
        <Panel title={tr("Merchant controls")}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-medium">{tr("Retire plan and deactivate mandates")}</p>
              <p className="text-sm text-muted">
                {tr("End all active mandates for this plan. This will stop future recurring charges for all subscribers.")}
              </p>
            </div>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                void loadActiveMandatesCount();
                setCancelModalOpen(true);
              }}
            >
              {tr("Deactivate all active mandates")}
            </button>
          </div>
        </Panel>
      )}

      {cancelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={tr("Deactivate all active mandates for {0}", { "0": plan.name || tr("Plan #{0}", { "0": plan.id }) })}>
          <div className="w-full max-w-md rounded-xl bg-surface p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold">{tr("Deactivate all active mandates?")}</h3>
            <p className="text-sm text-muted">
              {activeMandatesCount !== null
                ? tr("Active mandates to cancel: {0}", { "0": activeMandatesCount })
                : tr("This will immediately terminate all active mandates for plan #{0}. Subscribers will no longer be charged.", { "0": plan.id })}
            </p>
            {cancelling && (
              <div className="flex items-center gap-3 text-sm text-muted">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                {tr("Deactivating mandates… Please wait.")}
              </div>
            )}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                className="btn-ghost"
                disabled={cancelling}
                onClick={() => setCancelModalOpen(false)}
              >
                {tr("Cancel")}
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={cancelling}
                onClick={() => void handleCancelAllMandates()}
              >
                {cancelling ? tr("Deactivating…") : tr("Confirm deactivation")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
