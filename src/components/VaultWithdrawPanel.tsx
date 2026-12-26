"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/provider";
import { Panel, InlineError } from "@/components/ui";
import { AmountInput } from "@/components/AmountInput";
import { BottomSheet } from "@/components/BottomSheet";
import { LoadingButton } from "@/components/LoadingButton";
import { Money } from "@/components/Money";
import { checkWithdraw, fromStroops, maxDeposit, type TokenMeta } from "@/lib/format";
import type { VaultCommitment } from "@/lib/vault";

interface VaultWithdrawPanelProps {
  balance: bigint | null;
  commitment: VaultCommitment | null;
  vaultMeta: TokenMeta;
  nativeBalance: bigint | null;
  busy: string | null;
  networkMismatch: boolean;
  onDeposit: (amount: string) => Promise<void>;
  onWithdraw: (amount: string) => Promise<void>;
}

/**
 * Deposit and withdraw controls for the vault. Withdrawing is limited to the
 * vault balance, "Max free" fills only the part no active subscription needs,
 * and on mobile the free-versus-committed split opens in a bottom sheet.
 */
export function VaultWithdrawPanel({
  balance,
  commitment,
  vaultMeta,
  nativeBalance,
  busy,
  networkMismatch,
  onDeposit,
  onWithdraw,
}: VaultWithdrawPanelProps) {
  const { t: tr, formatAmount, localeTag } = useI18n();
  const [amount, setAmount] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);

  const withdrawCheck = checkWithdraw(amount, balance, vaultMeta.decimals, localeTag);
  const withdrawError = amount.trim() !== "" && !withdrawCheck.ok ? withdrawCheck.message : null;

  const freeBalance = commitment?.free ?? balance ?? 0n;
  const committedBalance = commitment?.committed ?? 0n;

  return (
    <Panel
      title={tr("Fund your vault")}
      subtitle={tr(
        "Charges are debited from this balance. Withdraw at any time — nothing is locked, but a withdrawal can stop upcoming charges: the next one fails if it finds the vault short.",
      )}
    >
      {balance !== null && (
        <div className="mb-4 sm:hidden">
          <button type="button" className="btn-ghost text-xs" onClick={() => setDetailsOpen(true)}>
            {tr("Vault balance")}
          </button>
          <BottomSheet open={detailsOpen} onClose={() => setDetailsOpen(false)} title={tr("Vault balance")}>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted">{tr("Freely withdrawable")}</dt>
                <dd className="font-semibold"><Money amount={freeBalance} meta={vaultMeta} /></dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{tr("Committed to subscriptions")}</dt>
                <dd className="font-semibold"><Money amount={committedBalance} meta={vaultMeta} /></dd>
              </div>
            </dl>
          </BottomSheet>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div className="max-[359px]:w-full max-[359px]:min-w-0 min-w-[12rem] flex-1">
          <AmountInput
            id="amount"
            label={tr("Amount ({0})", { "0": vaultMeta.symbol })}
            value={amount}
            onChange={setAmount}
            decimals={vaultMeta.decimals}
            placeholder="5.0"
            disabled={busy !== null}
            hint={
              nativeBalance !== null && vaultMeta.symbol === "XLM"
                ? tr("Wallet balance: {0}", { "0": formatAmount(nativeBalance, vaultMeta) })
                : tr("Accepts 5, 5.0 — and 5,0 where commas are decimals.")
            }
            hideError={withdrawError !== null}
            invalid={withdrawError !== null}
            {...(withdrawError ? { describedBy: "withdraw-amount-error" } : {})}
          />
          {withdrawError && <InlineError id="withdraw-amount-error">{withdrawError}</InlineError>}
        </div>
        <button
          type="button"
          className="btn-ghost"
          disabled={busy !== null || freeBalance <= 0n}
          onClick={() => setAmount(fromStroops(freeBalance, vaultMeta.decimals, vaultMeta.decimals))}
          aria-label="Fill the amount with the freely withdrawable balance"
          title={`Withdraw the free balance (${formatAmount(freeBalance, vaultMeta)})`}
        >
          Max free
        </button>
        <button
          type="button"
          className="btn-ghost"
          disabled={busy !== null || balance === null || balance === 0n}
          onClick={() => setAmount(fromStroops(balance ?? 0n, vaultMeta.decimals, vaultMeta.decimals))}
          aria-label="Fill the amount with the full vault balance"
          title={`Withdraw the full balance (${formatAmount(balance ?? 0n, vaultMeta)})`}
        >
          Max
        </button>
        <button
          type="button"
          className="btn-ghost"
          disabled={busy !== null || nativeBalance === null || nativeBalance === 0n}
          onClick={() => {
            // XLM pays the fees and the account's own reserve, so the most
            // that can be deposited is less than the balance on screen.
            const fill = vaultMeta.symbol === "XLM" ? maxDeposit(nativeBalance ?? 0n) : (nativeBalance ?? 0n);
            setAmount(fromStroops(fill, vaultMeta.decimals, vaultMeta.decimals));
          }}
          aria-label="Fill the amount with the maximum spendable wallet balance"
          title={
            vaultMeta.symbol === "XLM"
              ? tr("Fill max spendable balance (leaving the account reserve)")
              : tr("Fill full wallet balance")
          }
        >
          Max wallet
        </button>
        <LoadingButton
          variant="primary"
          loading={busy === "deposit"}
          loadingText={tr("Depositing…")}
          disabled={busy !== null || networkMismatch}
          onClick={() => void onDeposit(amount)}
        >
          {tr("Deposit")}
        </LoadingButton>
        <LoadingButton
          variant="ghost"
          loading={busy === "withdraw"}
          loadingText={tr("Withdrawing…")}
          disabled={busy !== null || networkMismatch || !withdrawCheck.ok}
          onClick={() => void onWithdraw(amount)}
        >
          {tr("Withdraw")}
        </LoadingButton>
      </div>
    </Panel>
  );
}