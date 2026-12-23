"use client";

import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type ApiMandate, type ApiVaultEvent, type StreamEvent } from "@/lib/api";
import { chainMandatesOf, sortVaultEventsNewestFirst } from "@/lib/chain";
import type { ConfiguredToken } from "@/lib/config";
import { useI18n } from "@/i18n/provider";
import { observeContractRecord } from "@/lib/contract-compat";
import { loadPayflow, payflow } from "@/lib/lazy-payflow";
import type { PaymentRow } from "@/lib/csv";
import { paymentRow, sortPaymentsNewestFirst } from "@/lib/payments";
import { buildReceiptData, type ReceiptData } from "@/lib/receipt";
import { useStream } from "@/lib/stream";
import { loadTokenMeta } from "@/lib/token";
import { config } from "@/lib/config";

export interface PaymentRecord {
  row: PaymentRow;
  /** Built once when the history loads; its date is filled in on download. */
  receipt: ReceiptData;
}

export type PaymentsState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "error"; message: string }
  | { status: "data"; rows: PaymentRecord[] };

export interface UseAccountDataOptions {
  /** Connected wallet address (used for the live stream and account switch). */
  address: string | null;
  /** The account whose data is shown: the wallet or a read-only `?address=`. */
  viewAddress: string | null;
  /** Source account for simulations. */
  source: string;
  /** Tokens whose classic trustlines are checked. */
  configuredTokens: readonly ConfiguredToken[];
}

/**
 * Data loading for the account page: vault balance, mandates, vault history,
 * payment history and live stream updates. The page only renders the state.
 */
export function useAccountData({
  address,
  viewAddress,
  source,
  configuredTokens,
}: UseAccountDataOptions) {
  const { t: tr } = useI18n();

  const [balance, setBalance] = useState<bigint | null>(null);
  const [mandates, setMandates] = useState<ApiMandate[] | null>(null);
  const [mandatesUnavailable, setMandatesUnavailable] = useState(false);
  const [history, setHistory] = useState<ApiVaultEvent[] | null>(null);
  const [payments, setPayments] = useState<PaymentsState>({ status: "loading" });
  const [paymentsReload, setPaymentsReload] = useState(0);
  const [indexerAvailable, setIndexerAvailable] = useState(false);
  const [mandatesFromApi, setMandatesFromApi] = useState(false);
  const [lastLoadedAt, setLastLoadedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pausedBy, setPausedBy] = useState<Map<number, "subscriber" | "merchant">>(new Map());
  const [missingTrustlines, setMissingTrustlines] = useState<ConfiguredToken[]>([]);

  // Read inside async callbacks to detect a wallet account switch mid-load.
  const addressRef = useRef<string | null>(viewAddress);
  useEffect(() => {
    addressRef.current = viewAddress;
  }, [viewAddress]);
  useEffect(() => {
    return () => {
      addressRef.current = null;
    };
  }, []);

  const load = useCallback(async () => {
    addressRef.current = viewAddress;
    if (!viewAddress) return;
    setRefreshing(true);
    const who = viewAddress;
    const [bal, res, hist] = await Promise.allSettled([
      payflow.vaultBalance(source, who, config.contracts.token),
      api.mandatesOf(who),
      api.vaultHistory(who),
    ]);
    // The wallet may have switched accounts while those reads were in flight.
    if (addressRef.current !== who) return;
    if (bal.status === "fulfilled") setBalance(bal.value);

    if (res.status === "fulfilled" && res.value) {
      res.value.mandates.forEach((mandate) => observeContractRecord("mandate", mandate));
      setMandates(res.value.mandates);
      setMandatesUnavailable(false);
      setMandatesFromApi(true);
    } else {
      // No indexer: read the subscriber's mandates from the contract.
      try {
        const fromChain = await chainMandatesOf(source, who);
        if (addressRef.current !== who) return;
        setMandates(fromChain);
        setMandatesUnavailable(false);
      } catch {
        if (addressRef.current !== who) return;
        setMandates(null);
        setMandatesUnavailable(true);
      }
      setMandatesFromApi(false);
    }

    if (addressRef.current !== who) return;

    // Vault history lives only in the indexer; without a backend there is no
    // contract-side event log to fall back to.
    if (hist.status === "fulfilled" && hist.value) {
      setHistory(sortVaultEventsNewestFirst(hist.value.events));
      setIndexerAvailable(true);
    } else {
      setHistory([]);
      setIndexerAvailable(false);
    }

    // Check classic asset trustlines for mandates in other tokens.
    if (who && configuredTokens.length > 0) {
      const { checkTrustline } = await loadPayflow();
      const missing: ConfiguredToken[] = [];
      for (const tok of configuredTokens) {
        if (tok.classicAsset) {
          const hasTrust = await checkTrustline(
            who,
            tok.classicAsset.code,
            tok.classicAsset.issuer,
          );
          if (!hasTrust) {
            missing.push(tok);
          }
        }
      }
      if (addressRef.current === who) {
        setMissingTrustlines(missing);
      }
    }
    if (addressRef.current === who) {
      setLastLoadedAt(Date.now());
      setRefreshing(false);
    }
  }, [viewAddress, source, configuredTokens]);

  // SSE stream for live updates (payflow-backend#19).
  useStream({
    address,
    role: "subscriber",
    onEvent: useCallback(
      (event: StreamEvent) => {
        if (event.type === "mandate_pause") {
          setPausedBy((prev) => {
            const next = new Map(prev);
            next.set(event.mandate_id, event.by);
            return next;
          });
        }
        if (event.type === "mandate_status") {
          setPausedBy((prev) => {
            const next = new Map(prev);
            if (event.status === "Active") {
              next.delete(event.mandate_id);
            }
            return next;
          });
        }
        if (
          event.type === "charge" ||
          event.type === "mandate_discount" ||
          event.type === "mandate_end"
        ) {
          void load();
        }
      },
      [load],
    ),
    enabled: api.isConfigured(),
  });

  useEffect(() => {
    // A different account means every previous value belongs to someone else:
    // clear them before the new reads start so no stale row survives a switch.
    startTransition(() => {
      setBalance(null);
      setMandates(null);
      setMandatesUnavailable(false);
      setHistory(null);
      setPayments({ status: "loading" });
      setIndexerAvailable(false);
      setMandatesFromApi(false);
      setLastLoadedAt(null);
      setRefreshing(false);
    });
    void load();
  }, [load]);

  /**
   * Past charges for the receipt list.
   *
   * Charge history exists only in the indexer, so contract-only mode says so
   * rather than pretending there are no payments.
   */
  useEffect(() => {
    if (!viewAddress) return;
    if (mandates === null) {
      setPayments({ status: "loading" });
      return;
    }
    if (!mandatesFromApi || typeof api.charges !== "function") {
      setPayments({ status: "unavailable" });
      return;
    }
    if (mandates.length === 0) {
      setPayments({ status: "data", rows: [] });
      return;
    }

    let live = true;
    setPayments({ status: "loading" });
    void (async () => {
      try {
        const histories = await Promise.all(
          mandates.map(async (mandate) => ({
            mandate,
            result: await api.charges(mandate.id),
          })),
        );
        if (!live) return;

        if (histories.some(({ result }) => !result)) {
          setPayments({ status: "unavailable" });
          return;
        }

        const records: PaymentRecord[] = [];
        for (const { mandate, result } of histories) {
          if (!result) continue;
          const tokenContract = mandate.token ?? config.contracts.token;
          const meta = await loadTokenMeta(tokenContract);
          for (const charge of result.charges) {
            records.push({
              row: paymentRow(charge, mandate, meta, tokenContract, "—"),
              receipt: buildReceiptData(charge, mandate, meta, null, charge.tx_hash),
            });
          }
        }
        if (!live) return;
        const byKey = new Map(
          records.map((record) => [
            `${record.row.mandateId}:${record.row.txHash}`,
            record,
          ]),
        );
        const sorted = sortPaymentsNewestFirst(records.map((record) => record.row))
          .map((row) => byKey.get(`${row.mandateId}:${row.txHash}`))
          .filter((record): record is PaymentRecord => record !== undefined);
        setPayments({ status: "data", rows: sorted });
      } catch (err) {
        if (!live) return;
        setPayments({
          status: "error",
          message:
            err instanceof Error
              ? err.message
              : tr("Could not load payment history."),
        });
      }
    })();

    return () => {
      live = false;
    };
  }, [viewAddress, mandates, mandatesFromApi, paymentsReload, tr]);

  const reloadPayments = useCallback(() => {
    setPaymentsReload((value) => value + 1);
  }, []);

  // Identify classic asset tokens in use by the subscriber's mandates.
  const classicTokens = useMemo(() => {
    const tokenIds = new Set(
      (mandates ?? []).map((m) => m.token ?? config.contracts.token),
    );
    return configuredTokens.filter((t) => t.classicAsset && tokenIds.has(t.id));
  }, [mandates, configuredTokens]);

  const checkTrustlines = useCallback(async () => {
    if (!viewAddress || classicTokens.length === 0) {
      setMissingTrustlines([]);
      return;
    }
    const { checkTrustline } = await loadPayflow();
    const missing: ConfiguredToken[] = [];
    for (const t of classicTokens) {
      if (t.classicAsset) {
        const has = await checkTrustline(
          viewAddress,
          t.classicAsset.code,
          t.classicAsset.issuer,
        );
        if (!has) missing.push(t);
      }
    }
    setMissingTrustlines(missing);
  }, [viewAddress, classicTokens]);

  useEffect(() => {
    void checkTrustlines();
  }, [checkTrustlines]);

  return {
    balance,
    mandates,
    mandatesUnavailable,
    history,
    payments,
    indexerAvailable,
    mandatesFromApi,
    lastLoadedAt,
    refreshing,
    pausedBy,
    missingTrustlines,
    addressRef,
    load,
    reloadPayments,
    checkTrustlines,
  };
}
