"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useI18n } from "@/i18n/provider";
import { api, type ApiPlan, type ApiMandate } from "@/lib/api";
import { chainMandatesFor, chainPlans } from "@/lib/chain";
import { Money } from "@/components/Money";
import { config } from "@/lib/config";
import { payflow } from "@/lib/lazy-payflow";
import { useWallet } from "@/lib/wallet";
import type { TokenMeta } from "@/lib/format";
import { metaFor } from "@/lib/token";
import { planAvailability } from "@/lib/availability";
import { checkChargeLimit, subscribeReadiness } from "@/lib/subscribe-confirmation";
import { SIGNATURE_CANCELLED_MESSAGE } from "@/lib/signature-error";
import { SignatureRejectedNotice } from "@/components/SignatureRejectedNotice";
import { DepositCoverageInput } from "@/components/DepositCoverageInput";
import { Notice, TxLink } from "@/components/ui";
import { TransactionProgress } from "@/components/TransactionProgress";
import { useTransactionProgress } from "@/lib/useTransactionProgress";

export function SubscribeCardFlow({
  plan,
  metas,
  now,
}: {
  plan: ApiPlan;
  metas: Map<string, TokenMeta>;
  now: number;
}) {
  const { t: tr, translateMessage } = useI18n();
  const { address, networkMismatch, signXdr } = useWallet();
  const [loadingMandates, setLoadingMandates] = useState(false);
  const [cancelledMandate, setCancelledMandate] = useState<ApiMandate | null>(null);
  const [lastAmount, setLastAmount] = useState<bigint | null>(null);
  const [maxCharges, setMaxCharges] = useState(() => getSubscribeDraft(plan.id)?.depositAmount ?? "");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Step-by-step feedback for the one wallet transaction this card runs (#512).
  const progress = useTransactionProgress();
  // The amount of the attempt the wallet rejected, so Retry can repeat it
  // without making the subscriber re-enter it.
  const [rejectedAmount, setRejectedAmount] = useState<bigint | null>(null);

  const walletState = useRef({ address, networkMismatch });
  useEffect(() => {
    walletState.current = { address, networkMismatch };
  }, [address, networkMismatch]);

  // Keep what the subscriber typed across a reload or a trip to the wallet
  // (#502). Session storage, not local storage: the draft belongs to this tab
  // and should not outlive it.
  useEffect(() => {
    if (maxCharges) {
      saveSubscribeDraft({ planId: plan.id, depositAmount: maxCharges, referralCode: "" });
    } else {
      clearSubscribeDraft(plan.id);
    }
  }, [plan.id, maxCharges]);

  const checkCancelledMandate = useCallback(async () => {
    if (!address) {
      setCancelledMandate(null);
      setLastAmount(null);
      return;
    }
    setLoadingMandates(true);
    try {
      let mandates: ApiMandate[] = [];
      const res = await api.mandatesFor(address);
      if (res) {
        mandates = res.mandates;
      } else {
        mandates = await chainMandatesFor(config.readSource, address);
      }
      // Find any cancelled mandate for this plan where subscriber is no longer subscribed
      const match = mandates.find(
        (m) => m.plan_id === plan.id && (m.status === "Cancelled" || m.status === "Ended")
      );
      // Ensure they don't have an active mandate for this plan currently
      const activeMatch = mandates.find(
        (m) => m.plan_id === plan.id && m.status === "Active"
      );

      if (match && !activeMatch) {
        setCancelledMandate(match);
        setLastAmount(BigInt(match.amount));
      } else {
        setCancelledMandate(null);
        setLastAmount(null);
      }
    } catch {
      setCancelledMandate(null);
      setLastAmount(null);
    } finally {
      setLoadingMandates(false);
    }
  }, [address, plan.id]);

  useEffect(() => {
    void checkCancelledMandate();
  }, [checkCancelledMandate]);

  const availability = planAvailability(plan, now);
  const unavailable = plan.active !== 1 ? "This plan is closed to new subscriptions." : availability.reason;
  const chargeLimitCheck = checkChargeLimit(maxCharges ? String(maxCharges) : undefined);
  // One place that decides whether the action can run and why not, so the
  // disabled state and the reasons on screen cannot drift apart.
  const readiness = subscribeReadiness({
    address,
    networkMismatch,
    planReason: unavailable,
    maxCharges: maxCharges ? String(maxCharges) : undefined,
  });
  const reasonIds = [
    readiness.walletReason ? `flow-wallet-${plan.id}` : null,
    readiness.networkReason ? `flow-network-${plan.id}` : null,
    !chargeLimitCheck.ok ? `max-charges-error-${plan.id}` : null,
  ].filter((id): id is string => id !== null);

  async function handleSubscribeOrReactivate(depositAmount: bigint) {
    if (!address) {
      setError(tr("Connect a wallet first."));
      return;
    }
    if (networkMismatch) {
      setError(tr("Switch your wallet to the correct network first."));
      return;
    }
    if (unavailable) {
      setError(unavailable);
      return;
    }
    if (!chargeLimitCheck.ok) {
      return;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    progress.start();
    setRejectedAmount(depositAmount);

    try {
      const res = await api.plans();
      const plans = res ? res.plans : await chainPlans(address);
      const latest = plans.find((p) => p.id === plan.id);
      if (!latest || latest.active !== 1) throw new Error(tr("This plan is no longer available."));

      if (walletState.current.address !== address || walletState.current.networkMismatch) {
        throw new Error(tr("Wallet changed. Check your wallet and try again."));
      }

      // One signature funds the vault and opens the mandate; if either part
      // fails, neither happens.
      const tx = await payflow.subscribeWithDeposit(
        address,
        progress.trackSigner(signXdr),
        plan.id,
        latest.token || config.contracts.token,
        chargeLimitCheck.limit,
        depositAmount,
      );
      progress.succeed();
      setDone(tx);
      clearSubscribeDraft(plan.id);
      setRejectedAmount(null);
      await checkCancelledMandate();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // The step list shows the failure inline, on the step that failed.
      progress.fail(message);
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  if (loadingMandates) {
    return <div className="py-4 text-sm text-muted">{tr("Checking subscription history...")}</div>;
  }

  return (
    <div className="space-y-4">
      <TransactionProgress step={progress.step} stepError={progress.stepError} />
      {/* A wallet rejection is the subscriber's own choice, not a failure, so
          it gets a plain notice with a retry rather than an error. */}
      {error === SIGNATURE_CANCELLED_MESSAGE && rejectedAmount !== null ? (
        <SignatureRejectedNotice
          onRetry={() => {
            setError(null);
            void handleSubscribeOrReactivate(rejectedAmount);
          }}
        />
      ) : error ? (
        <Notice tone="error">{error}</Notice>
      ) : null}
      {done && (
        <Notice tone="ok">
          {cancelledMandate ? tr("Successfully re-subscribed!") : tr("Subscribed successfully!")}{ " " }
          <TxLink hash={done} />
        </Notice>
      )}
        <div>
        <label htmlFor={`max-charges-${plan.id}`} className="block text-sm font-medium">
          {tr("Max charges (0 for open-ended)")}
        </label>
        <input
          id={`max-charges-${plan.id}`}
          type="text"
          inputMode="numeric"
          className="input mt-1 w-full"
          placeholder="0"
          value={maxCharges}
          onChange={(e) => setMaxCharges(e.target.value)}
          aria-invalid={!chargeLimitCheck.ok || undefined}
          aria-describedby={!chargeLimitCheck.ok ? `max-charges-error-${plan.id}` : undefined}
        />
        {!chargeLimitCheck.ok && (
          <p id={`max-charges-error-${plan.id}`} role="alert" className="mt-1 text-xs text-error">
            {translateMessage(chargeLimitCheck.message)}
          </p>
        )}
      </div>

      {readiness.walletReason && (
        <p id={`flow-wallet-${plan.id}`} className="text-xs text-muted">
          {tr(readiness.walletReason)}
        </p>
      )}
      {readiness.networkReason && (
        <p id={`flow-network-${plan.id}`} className="text-xs text-muted">
          {tr(readiness.networkReason)}
        </p>
      )}

      <div aria-describedby={reasonIds.length > 0 ? reasonIds.join(" ") : undefined}>
      <DepositCoverageInput
        planAmount={BigInt(plan.amount)}
        decimals={7}
        symbol="XLM"
        busy={busy}
        disabled={Boolean(unavailable) || !readiness.ready}
        onDeposit={handleSubscribeOrReactivate}
        initialAmount={lastAmount !== null ? lastAmount : undefined}
        ctaLabel={cancelledMandate ? tr("Reactivate") : tr("Subscribe")}
      />
      </div>
    </div>
  );
}
/**
 * A subscriber's unsent plan terms, kept per tab so a reload or a trip to the
 * wallet does not lose what they typed (#502).
 */
const SESSION_STORAGE_KEY_PREFIX = "payflow_subscribe_draft_";

export interface SubscribeDraft {
  planId: number;
  depositAmount: string;
  referralCode: string;
}

export function getSubscribeDraft(planId: number): SubscribeDraft | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(`${SESSION_STORAGE_KEY_PREFIX}${planId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SubscribeDraft>;
    return {
      planId,
      depositAmount: typeof parsed.depositAmount === "string" ? parsed.depositAmount : "",
      referralCode: typeof parsed.referralCode === "string" ? parsed.referralCode : "",
    };
  } catch {
    return null;
  }
}

export function saveSubscribeDraft(draft: SubscribeDraft): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(
      `${SESSION_STORAGE_KEY_PREFIX}${draft.planId}`,
      JSON.stringify({
        depositAmount: draft.depositAmount,
        referralCode: draft.referralCode,
      }),
    );
  } catch {
    // Storage can be full or blocked; a lost draft must never break subscribing.
  }
}

export function clearSubscribeDraft(planId: number): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(`${SESSION_STORAGE_KEY_PREFIX}${planId}`);
  } catch {
    // As above: ignore storage failures.
  }
}

interface SubscribeCardFlowProps {
  plans: ApiPlan[];
  onSubscribe: (plan: ApiPlan, maxCharges: string) => void;
  busyPlanId: number | null;
  maxChargesMap: Record<number, string>;
  onMaxChargesChange: (planId: number, value: string) => void;
  metas?: Map<string, TokenMeta>;
}

export function PlanComparisonTable({
  plans,
  onSubscribe,
  busyPlanId,
  maxChargesMap,
  onMaxChargesChange,
  metas,
}: SubscribeCardFlowProps & { metas?: Map<string, TokenMeta> }) {
  const { t: tr, formatPeriod } = useI18n();
  const resolvedMetas = metas ?? new Map();

  if (plans.length <= 2) {
    return null;
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={tr("Plan comparison table")}
      className="overflow-x-auto my-6 border border-edge rounded-lg focus:outline-none focus:ring-2 focus:ring-accent"
    >
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-edge bg-fg/[0.02]">
            <th scope="col" className="p-3 font-semibold">{tr("Plan name")}</th>
            <th scope="col" className="p-3 font-semibold">{tr("Price")}</th>
            <th scope="col" className="p-3 font-semibold">{tr("Billing period")}</th>
            <th scope="col" className="p-3 font-semibold">{tr("Trial")}</th>
            <th scope="col" className="p-3 font-semibold">{tr("Max charges")}</th>
            <th scope="col" className="p-3 font-semibold text-right">{tr("Action")}</th>
          </tr>
        </thead>
        <tbody>
          {plans.map((plan) => {
            const maxCharges = maxChargesMap[plan.id] ?? "";
            const isBusy = busyPlanId === plan.id;

            return (
              <tr key={plan.id} className="border-b border-edge/60 last:border-0">
                <td className="p-3 font-medium whitespace-nowrap">
                  {plan.name || `Plan #${plan.id}`}
                </td>
                <td className="p-3 font-mono">
                  <Money amount={BigInt(plan.amount)} meta={metaFor(resolvedMetas, plan.token || config.contracts.token)} />
                </td>
                <td className="p-3">
                  {formatPeriod(plan.period)}
                </td>
                <td className="p-3">
                  {plan.trial ? Math.round(plan.trial / 86400) : 0}
                </td>
                <td className="p-3">
                  <input
                    type="number"
                    min="0"
                    aria-label={tr("Max charges for {name}", { name: plan.name || `Plan #${plan.id}` })}
                    value={maxCharges}
                    onChange={(e) => onMaxChargesChange(plan.id, e.target.value)}
                    className="w-24 px-2 py-1 text-right text-sm border rounded bg-transparent border-edge"
                  />
                </td>
                <td className="p-3 text-right">
                  <button
                    type="button"
                    disabled={isBusy || plan.active !== 1}
                    onClick={() => onSubscribe(plan, maxCharges)}
                    className="px-3 py-1 bg-accent text-ink rounded text-sm hover:opacity-90 disabled:opacity-50"
                  >
                    {isBusy ? tr("Subscribing...") : tr("Subscribe")}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
