"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  api,
  type ApiMandate,
  type ApiPlan,
  type MerchantSummary,
  type StreamEvent,
} from "@/lib/api";
import {
  chainMerchantMandatesPage,
  chainMerchantSummary,
  chainPlanSubscriberCount,
  chainPlansOf,
  chainUnpaidMandates,
  endable,
  mergeMandates,
  MERCHANT_MANDATE_PAGE_SIZE,
  type UnpaidMandate,
} from "@/lib/chain";
import { config } from "@/lib/config";
import { observeContractRecord } from "@/lib/contract-compat";
import { payflow } from "@/lib/lazy-payflow";
import { useStream } from "@/lib/stream";

export type PlanStat = {
  subscriber_count: number;
  total_collected?: string;
  cancellations?: number;
} | null;

export interface UseMerchantDataOptions {
  /** Connected merchant address. */
  address: string | null;
  /**
   * Called with each freshly loaded mandate list so the page can prune its
   * batch selection to the rows still present.
   */
  onMandatesLoaded?: (rows: ApiMandate[]) => void;
}

/**
 * Data loading for the merchant dashboard: plans, mandates (paged), unpaid
 * mandates, summary, per-plan stats, subscriber balances and live updates.
 * The page only renders the returned state.
 */
export function useMerchantData({ address, onMandatesLoaded }: UseMerchantDataOptions) {
  const [plans, setPlans] = useState<ApiPlan[] | null>(null);
  const [mandates, setMandates] = useState<ApiMandate[] | null>(null);
  const [unpaidMandates, setUnpaidMandates] = useState<UnpaidMandate[] | null>(null);
  const [summary, setSummary] = useState<MerchantSummary | null>(null);
  const [planStats, setPlanStats] = useState<Record<number, PlanStat>>({});
  const [balances, setBalances] = useState<Record<string, bigint | null>>({});
  const [mandateTotal, setMandateTotal] = useState<number | null>(null);
  const [mandatesComplete, setMandatesComplete] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [lastLoadedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pausedBy, setPausedBy] = useState<Map<number, "subscriber" | "merchant">>(new Map());

  // Keep the callback current without making `load` change identity.
  const onMandatesLoadedRef = useRef(onMandatesLoaded);
  useEffect(() => {
    onMandatesLoadedRef.current = onMandatesLoaded;
  }, [onMandatesLoaded]);

  // Mirrors the live wallet address so a page that resolves after the wallet
  // switched accounts cannot write the previous merchant's rows onto the new
  // one's dashboard.
  const addressRef = useRef(address);
  useEffect(() => {
    addressRef.current = address;
  }, [address]);

  /**
   * One page of the merchant's mandates: newest first, `offset` rows already
   * shown. The indexer is preferred; contract state is the fallback.
   */
  const readMandatePage = useCallback(
    async (
      merchant: string,
      offset: number,
    ): Promise<{ rows: ApiMandate[]; total: number | null; done: boolean }> => {
      const fromApi = api.isConfigured()
        ? await api.mandatesFor(merchant, { offset, limit: MERCHANT_MANDATE_PAGE_SIZE })
        : null;
      if (fromApi) {
        return {
          rows: fromApi.mandates,
          total: null,
          done: fromApi.mandates.length < MERCHANT_MANDATE_PAGE_SIZE,
        };
      }
      const page = await chainMerchantMandatesPage(
        merchant,
        merchant,
        offset,
        MERCHANT_MANDATE_PAGE_SIZE,
      );
      return {
        rows: page.rows,
        total: page.total,
        done: page.total !== null && offset + page.rows.length >= page.total,
      };
    },
    [],
  );

  /** Read vault balances for subscribers not already looked up. */
  const readBalances = useCallback(
    async (subscribers: string[]): Promise<Record<string, bigint | null>> => {
      if (!address) return {};
      const settled = await Promise.allSettled(
        subscribers.map((sub) => payflow.vaultBalance(address, sub, config.contracts.token)),
      );
      const found: Record<string, bigint | null> = {};
      subscribers.forEach((sub, i) => {
        if (settled[i]?.status === "fulfilled") found[sub] = settled[i].value;
      });
      return found;
    },
    [address],
  );

  const load = useCallback(async () => {
    if (!address) return;
    setRefreshing(true);
    const [p, m, s] = await Promise.all([
      api.plans(address),
      // A failed fallback read must not take the whole dashboard down with it.
      readMandatePage(address, 0).catch(() => ({ rows: [], total: null, done: true })),
      api.merchantSummary(address),
    ]);

    let loadedPlans: ApiPlan[] = [];
    if (p) {
      p.plans.forEach((plan) => observeContractRecord("plan", plan));
      loadedPlans = p.plans;
    } else {
      try {
        loadedPlans = await chainPlansOf(address, address);
      } catch {
        loadedPlans = [];
      }
    }

    const rows = m.rows;

    // The wallet may have switched accounts while these reads were in flight.
    if (addressRef.current !== address) return;

    setPlans(loadedPlans);
    setMandates(rows);
    setMandateTotal(m.total);
    setMandatesComplete(m.done);
    setMoreError(null);
    rows.forEach((mandate) => observeContractRecord("mandate", mandate));
    onMandatesLoadedRef.current?.(rows);

    // Load unpaid mandates.
    try {
      const unpaidResponse = await api.unpaidMandates(address);
      if (unpaidResponse && unpaidResponse.unpaid) {
        const now = Math.floor(Date.now() / 1000);
        const unpaidList: UnpaidMandate[] = await Promise.all(
          unpaidResponse.unpaid.map(async (mandate) => {
            try {
              const amount = BigInt(mandate.amount);
              const balance = await payflow.vaultBalance(
                address,
                mandate.subscriber,
                mandate.token ?? config.contracts.token,
              );
              const shortfall = balance !== null && amount > balance ? amount - balance : 0n;
              return {
                mandate,
                shortfall,
                overdueDuration: now - mandate.next_charge,
              };
            } catch {
              return {
                mandate,
                shortfall: BigInt(mandate.amount),
                overdueDuration: now - mandate.next_charge,
              };
            }
          }),
        );
        setUnpaidMandates(unpaidList.filter((u) => u.shortfall > 0n));
      } else {
        // Fallback to contract-only mode.
        try {
          const unpaidList = await chainUnpaidMandates(address, address);
          setUnpaidMandates(unpaidList);
        } catch {
          setUnpaidMandates([]);
        }
      }
    } catch {
      // API method doesn't exist or failed - fallback to contract-only mode.
      try {
        const unpaidList = await chainUnpaidMandates(address, address);
        setUnpaidMandates(unpaidList);
      } catch {
        setUnpaidMandates([]);
      }
    }

    // Revenue totals come from charge history, which only the indexer has.
    setSummary(s ?? chainMerchantSummary(address, rows));

    // Per-plan stats: try the backend first; fall back to the contract for
    // the subscriber count only.
    if (loadedPlans.length > 0) {
      void Promise.all(
        loadedPlans.map(async (plan) => {
          const apiStats =
            typeof api.planStats === "function" ? await api.planStats(plan.id) : null;
          if (apiStats !== null) {
            setPlanStats((prev) => ({ ...prev, [plan.id]: apiStats }));
            return;
          }
          const count = await chainPlanSubscriberCount(address, plan.id);
          setPlanStats((prev) => ({
            ...prev,
            [plan.id]: count !== null ? { subscriber_count: count } : null,
          }));
        }),
      );
    }

    // Read each subscriber's vault balance in parallel.
    const b = await readBalances([...new Set(rows.map((row) => row.subscriber))]);
    if (addressRef.current !== address) return;
    setBalances(b);
  }, [address, readBalances, readMandatePage]);

  /**
   * Read the next page of older mandates and append it.
   *
   * Paging is offset based because the contract index is; `mergeMandates`
   * keys by id so a subscription opened mid-page cannot duplicate a row.
   */
  const loadMoreMandates = useCallback(async () => {
    if (!address || mandates === null || moreBusy || mandatesComplete) return;
    const merchant = address;
    setMoreBusy(true);
    setMoreError(null);
    try {
      const page = await readMandatePage(merchant, mandates.length);
      if (addressRef.current !== merchant) return;

      const merged = mergeMandates(mandates, page.rows);
      page.rows.forEach((mandate) => observeContractRecord("mandate", mandate));
      setMandates(merged);
      if (page.total !== null) setMandateTotal(page.total);
      // Stop when the source says it is done, or when a page added nothing.
      if (page.done || merged.length === mandates.length) setMandatesComplete(true);
      // Without the backend, the totals are derived from the rows on screen.
      setSummary((prev) =>
        prev && prev.totalCollected !== null ? prev : chainMerchantSummary(merchant, merged),
      );

      const unseen = [...new Set(page.rows.map((row) => row.subscriber))].filter(
        (subscriber) => !(subscriber in balances),
      );
      if (unseen.length > 0) {
        const found = await readBalances(unseen);
        if (addressRef.current !== merchant) return;
        setBalances((prev) => ({ ...prev, ...found }));
      }
    } catch (err) {
      setMoreError(err instanceof Error ? err.message : String(err));
    } finally {
      setMoreBusy(false);
    }
  }, [address, mandates, moreBusy, mandatesComplete, readMandatePage, balances, readBalances]);

  // SSE stream for live updates (payflow-backend#19).
  useStream({
    address,
    role: "merchant",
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
    void load();
  }, [load]);

  return {
    plans,
    mandates,
    unpaidMandates,
    summary,
    planStats,
    balances,
    mandateTotal,
    mandatesComplete,
    moreBusy,
    moreError,
    lastLoadedAt,
    refreshing,
    pausedBy,
    readMandatePage,
    readBalances,
    load,
    loadMoreMandates,
  };
}
