"use client";

import React, { useState, useEffect, useCallback } from "react";
import { api, type ApiPlan } from "@/lib/api";
import { useI18n } from "@/i18n/provider";
import { Money } from "@/components/Money";
import { chainPlans } from "@/lib/chain";
import { config } from "@/lib/config";
import { payflow } from "@/lib/lazy-payflow";
import { useWallet } from "@/lib/wallet";
import { metaFor } from "@/lib/token";
import type { TokenMeta } from "@/lib/format";
import { planAvailability } from "@/lib/availability";
import { checkChargeLimit } from "@/lib/subscribe-confirmation";
import { TxLink } from "@/components/ui";





export function SubscribeCardFlow({
  plan,
  metas,
  now,
}: {
  plan: ApiPlan;
  metas: Map<string, TokenMeta>;
  now: number;
}) {
  const { t: tr, formatAmount, translateMessage } = useI18n();
  const { address, networkMismatch, signXdr } = useWallet();

  const [vaultBalance, setVaultBalance] = useState<bigint | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [maxChargesInput, setMaxChargesInput] = useState(() => {
    const draft = getSubscribeDraft(plan.id);
    return draft ? draft.depositAmount : "";
  });
  const [referralCodeInput, setReferralCodeInput] = useState(() => {
    const draft = getSubscribeDraft(plan.id);
    return draft ? draft.referralCode : "";
  });
  const [busyStep, setBusyStep] = useState<"deposit" | "subscribe" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [depositHash, setDepositHash] = useState<string | null>(null);
  const [subscribeHash, setSubscribeHash] = useState<string | null>(null);

  const tokenContract = plan.token || config.contracts.token;
  const meta = metaFor(metas, tokenContract);

  const amountBig = BigInt(plan.amount ?? 0n);
  // Suggest price * cap or 3 periods (default 3 periods = amount * 3)
  const suggestedDeposit = amountBig * 3n;

  const loadBalance = useCallback(async () => {
    if (!address) {
      setVaultBalance(null);
      return;
    }
    setLoadingBalance(true);
    try {
      const bal = await payflow.vaultBalance(address, address, tokenContract);
      setVaultBalance(bal);
    } catch {
      setVaultBalance(null);
    } finally {
      setLoadingBalance(false);
    }
  }, [address, tokenContract]);

  useEffect(() => {
    void loadBalance();
  }, [loadBalance]);

  useEffect(() => {
    if (maxChargesInput || referralCodeInput) {
      saveSubscribeDraft({
        planId: plan.id,
        depositAmount: maxChargesInput,
        referralCode: referralCodeInput,
      });
    }
  }, [plan.id, maxChargesInput, referralCodeInput]);

  const isFunded = vaultBalance !== null && vaultBalance >= amountBig;

  async function handleDeposit() {
    if (!address) {
      setError(tr("Connect a wallet first."));
      return;
    }
    if (networkMismatch) {
      setError(tr("Switch your wallet to the correct network first."));
      return;
    }
    setBusyStep("deposit");
    setError(null);
    setDepositHash(null);
    try {
      const hash = await payflow.deposit(address, signXdr, tokenContract, suggestedDeposit);
      setDepositHash(hash);
      await loadBalance();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyStep(null);
    }
  }

  async function handleSubscribe() {
    if (!address) {
      setError(tr("Connect a wallet first."));
      return;
    }
    if (networkMismatch) {
      setError(tr("Switch your wallet to the correct network first."));
      return;
    }
    const cap = checkChargeLimit(maxChargesInput);
    if (!cap.ok) {
      document.getElementById(`max-charges-${plan.id}`)?.focus();
      return;
    }
    const limit = cap.limit;
    setBusyStep("subscribe");
    setError(null);
    setSubscribeHash(null);
    try {
      const res = await api.plans();
      const plansList = res ? res.plans : await chainPlans(address);
      const latest = plansList.find((p) => p.id === plan.id);
      if (!latest || latest.active !== 1) {
        throw new Error(tr("This plan is no longer available."));
      }
      const hash = await payflow.subscribe(
        address,
        signXdr,
        plan.id,
        limit
      );
      setSubscribeHash(hash);
      clearSubscribeDraft(plan.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyStep(null);
    }
  }

  const cap = checkChargeLimit(maxChargesInput);
  const unavailable = plan.active !== 1
    ? "This plan is closed to new subscriptions."
    : planAvailability(plan, now).reason;

  if (unavailable) {
    return (
      <div className="mt-3 text-xs text-muted">
        {tr(unavailable)}
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-3 rounded-lg border border-edge/80 p-3 bg-fg/[0.02]">
      <div className="flex items-center justify-between text-xs font-medium text-muted">
        <span>{tr("Subscription Flow")}</span>
        {address && !loadingBalance && (
          <span>
            {tr("Vault Balance:")} <strong className="tabular-nums text-fg"><Money amount={vaultBalance ?? 0n} meta={meta} /></strong>
          </span>
        )}
      </div>

      {error && (
        <div role="alert" className="rounded bg-danger/10 p-2 text-xs text-danger">
          {error}
        </div>
      )}

      {!isFunded && (
        <div className="space-y-2 rounded border border-edge p-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium">
              {tr("Step 1: Fund Vault")}
            </span>
            <span className="text-muted">
              {tr("Suggested: {0}", { 0: formatAmount(suggestedDeposit, meta) })}
            </span>
          </div>
          <p className="text-xs text-muted">
            {tr("Your vault needs at least one period's payment to prevent immediate past-due status.")}
          </p>
          {depositHash ? (
            <div className="text-xs text-accent">
              {tr("Deposit successful!")} <TxLink hash={depositHash} />
            </div>
          ) : (
            <button
              type="button"
              className="btn-primary w-full text-xs py-1.5"
              onClick={() => void handleDeposit()}
              disabled={busyStep !== null}
            >
              {busyStep === "deposit" ? tr("Depositing…") : tr("Fund Vault ({0})", { 0: formatAmount(suggestedDeposit, meta) })}
            </button>
          )}
        </div>
      )}

      <div className="space-y-2 rounded border border-edge p-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium">
            {isFunded ? tr("Step 1: Subscribe") : tr("Step 2: Subscribe")}
          </span>
        </div>
        <div>
          <label className="block text-[11px] text-muted mb-1" htmlFor={`max-charges-${plan.id}`}>
            {tr("Max charges (0 for open-ended)")}
          </label>
          <input
            id={`max-charges-${plan.id}`}
            type="number"
            min="0"
            step="1"
            className="input text-xs h-8"
            value={maxChargesInput}
            onChange={(e) => setMaxChargesInput(e.target.value)}
            placeholder="0"
            disabled={busyStep !== null}
            aria-invalid={!cap.ok || undefined}
            aria-describedby={!cap.ok ? `max-charges-error-${plan.id}` : undefined}
          />
          {!cap.ok && (
            <p id={`max-charges-error-${plan.id}`} role="alert" className="mt-1 text-xs text-danger">
              {translateMessage(cap.message)}
            </p>
          )}
        </div>
        {subscribeHash ? (
          <div className="text-xs text-accent">
            {tr("Subscribed successfully!")} <TxLink hash={subscribeHash} />
          </div>
        ) : (
          <button
            type="button"
            className="btn-primary w-full text-xs py-1.5"
            onClick={() => void handleSubscribe()}
            disabled={busyStep !== null || (!isFunded && !depositHash)}
          >
            {busyStep === "subscribe" ? tr("Subscribing…") : tr("Open Mandate")}
          </button>
        )}
      </div>
    </div>
  );
}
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
    // ignore storage errors
  }
}

export function clearSubscribeDraft(planId: number): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(`${SESSION_STORAGE_KEY_PREFIX}${planId}`);
  } catch {
    // ignore storage errors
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
