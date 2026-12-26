"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { api, type ApiMandate, type ApiPlan } from "@/lib/api";
import { chainPlansOf } from "@/lib/chain";
import { config } from "@/lib/config";
import { metaFor } from "@/lib/token";
import { quoteUpgrade } from "@/lib/proration";
import type { TokenMeta } from "@/lib/format";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Money } from "@/components/Money";

/**
 * Switch an open mandate to another active plan of the same merchant and token.
 * It lists the candidate plans, previews what the contract will charge now
 * (`quoteUpgrade`) and what the next scheduled charge becomes, and hands the
 * chosen plan id to `onConfirm`, which sends the `upgrade` transaction.
 */
export function MandatePlanChangeModal({
  mandate,
  metas,
  busy,
  error,
  disabled = false,
  onConfirm,
  onCancel,
}: {
  mandate: ApiMandate;
  metas: Map<string, TokenMeta>;
  busy: boolean;
  error?: string | null;
  /** True while a write cannot be sent, e.g. the wallet is on the wrong network. */
  disabled?: boolean;
  onConfirm: (planId: number) => void;
  onCancel: () => void;
}) {
  const { t: tr, formatAmount } = useI18n();
  const [plans, setPlans] = useState<ApiPlan[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const tokenContract = mandate.token ?? config.contracts.token;
  const meta = metaFor(metas, tokenContract);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await api.plans(mandate.merchant);
        const all = res ? res.plans : await chainPlansOf(config.readSource, mandate.merchant);
        if (!live) return;
        // The contract only moves a mandate to an active plan of the same
        // merchant and token, so anything else is not offered.
        setPlans(
          all.filter(
            (p) =>
              p.merchant === mandate.merchant &&
              p.active === 1 &&
              p.id !== mandate.plan_id &&
              p.token === tokenContract,
          ),
        );
      } catch (err) {
        if (!live) return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setPlans([]);
      }
    })();
    return () => {
      live = false;
    };
  }, [mandate.merchant, mandate.plan_id, tokenContract]);

  const selected = plans?.find((p) => p.id === selectedId) ?? null;
  const quote = selected
    ? quoteUpgrade({
        oldAmount: BigInt(mandate.amount),
        newAmount: BigInt(selected.amount),
        oldPeriod: mandate.period,
        nextCharge: mandate.next_charge,
        now: Math.floor(Date.now() / 1000),
      })
    : null;
  const shownError = error ?? loadError;

  return (
    <ConfirmDialog
      open
      onCancel={onCancel}
      onConfirm={() => {
        if (selected) onConfirm(selected.id);
      }}
      title={`Change plan for subscription #${mandate.id}?`}
      confirmLabel={"Confirm change plan"}
      busy={busy}
      busyLabel={"Changing plan…"}
      confirmDisabled={selected === null || disabled}
      error={shownError ?? undefined}
    >
      {plans === null ? (
        <p role="status" className="text-sm text-muted">
          {"Loading available plans…"}
        </p>
      ) : plans.length === 0 ? (
        <p className="text-sm text-muted">
          {"No other active plans available from this merchant."}
        </p>
      ) : (
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor={`plan-change-${mandate.id}`}>
              {"Select new plan"}
            </label>
            <select
              id={`plan-change-${mandate.id}`}
              className="input"
              value={selectedId ?? ""}
              onChange={(e) => setSelectedId(e.target.value === "" ? null : Number(e.target.value))}
              disabled={busy}
            >
              <option value="">{"Choose a plan…"}</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name || tr("Plan #{0}", { "0": p.id })} ({formatAmount(BigInt(p.amount), meta)})
                </option>
              ))}
            </select>
          </div>

          {selected && quote && (
            <div className="space-y-2 rounded-lg border border-edge/60 p-4 text-sm" aria-live="polite">
              <dl className="space-y-2">
                <div className="flex justify-between gap-4">
                  <dt>{"Prorated charge now"}</dt>
                  <dd>
                    <Money amount={quote.chargedNow} meta={meta} className="font-semibold" />
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>{"Next scheduled charge"}</dt>
                  <dd>
                    <Money amount={quote.nextChargeAmount} meta={meta} className="font-semibold" />
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-muted">
                {quote.direction === "upgrade"
                  ? "Moving to a pricier plan charges the difference for the rest of this billing cycle now. The billing date does not change."
                  : "Nothing is charged or refunded now. The new price applies from the next scheduled charge."}
              </p>
            </div>
          )}
        </div>
      )}
    </ConfirmDialog>
  );
}
