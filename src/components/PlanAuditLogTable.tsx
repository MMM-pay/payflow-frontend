"use client";

import { useEffect, useState, useMemo } from "react";
import { useI18n } from "@/i18n/provider";
import { api, type ApiPlanAuditEntry } from "@/lib/api";
import { AddressDisplay } from "./AddressDisplay";
import { useCallback } from "react";
import { Empty, Notice, Panel, SkeletonRows } from "./ui";

type PlanAuditLogState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "error" }
  | { status: "data"; entries: ApiPlanAuditEntry[] };

interface PlanAuditLogTableProps {
  merchant: string;
  apiConfigured: boolean;
  availablePlanIds?: number[];
}

export function PlanAuditLogTable({
  merchant,
  apiConfigured,
  availablePlanIds = [],
}: PlanAuditLogTableProps) {
  const { t: tr } = useI18n();
  const [selectedPlanId, setSelectedPlanId] = useState<string>("all");
  const [state, setState] = useState<PlanAuditLogState>({ status: "loading" });

  const numericPlanId =
    selectedPlanId !== "all" ? Number(selectedPlanId) : undefined;

  const loadAuditLog = useCallback(() => {
    if (!apiConfigured) {
      setState({ status: "unavailable" });
      return;
    }

    let live = true;
    setState({ status: "loading" });
    // Start the call inside the chain so a synchronous throw — an older client
    // without this endpoint, for one — lands in the same catch as a rejection.
    // This report is one panel on the dashboard and must never take it down.
    void Promise.resolve()
      .then(() => api.planAuditLog(merchant, numericPlanId))
      .then((body) => {
        if (!live) return;
        if (body === null) {
          setState({ status: "unavailable" });
          return;
        }
        setState({ status: "data", entries: body.entries });
      })
      .catch(() => {
        if (live) setState({ status: "unavailable" });
      });

    return () => {
      live = false;
    };
  }, [apiConfigured, merchant, numericPlanId]);

  useEffect(() => {
    return loadAuditLog();
  }, [loadAuditLog]);

  return (
    <Panel
      title={tr("Plan audit log")}
      subtitle={tr("Chronological log of changes made to each plan, including price changes, deactivations, and updates.")}
      actions={
        availablePlanIds.length > 0 ? (
          <div className="flex items-center gap-2">
            <label htmlFor="plan-audit-filter" className="text-xs text-muted">
              {tr("Filter by plan:")}
            </label>
            <select
              id="plan-audit-filter"
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="rounded border border-edge bg-panel px-2 py-1 text-xs"
            >
              <option value="all">{tr("All plans")}</option>
              {availablePlanIds.map((id) => (
                <option key={id} value={String(id)}>
                  {tr("Plan #{0}", { "0": id })}
                </option>
              ))}
            </select>
          </div>
        ) : null
      }
    >
      {!apiConfigured ? (
        <Notice tone="info">
          {
            tr(
              "Plan audit log requires the payflow backend. Configure NEXT_PUBLIC_API_URL to enable this report.",
            )
          }
        </Notice>
      ) : state.status === "loading" ? (
        <SkeletonRows rows={3} label={tr("Loading plan audit log")} />
      ) : state.status === "unavailable" ? (
        <Empty title={tr("Plan audit log unavailable")}>
          {
            tr(
              "The payflow backend is not reachable or does not serve this report yet.",
            )
          }
        </Empty>
      ) : state.status === "error" ? (
        <Notice tone="error">
          {
            tr(
              "The backend returned an incomplete or inconsistent audit log report.",
            )
          }
        </Notice>
      ) : state.entries.length === 0 ? (
        <Empty title={tr("No plan changes recorded")}>
          {
            tr(
              "No plan modifications or events have been logged for this merchant yet.",
            )
          }
        </Empty>
      ) : (
        <div
          className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          role="region"
          aria-label={tr("Plan audit log entries")}
          tabIndex={0}
        >
          <table className="w-full text-start text-sm" aria-label={tr("Plan audit log table")}>
            <caption className="sr-only">
              {
                tr(
                  "Chronological log of changes made to plans, showing timestamp, actor, change type, old value, and new value",
                )
              }
            </caption>
            <thead>
              <tr className="border-b border-edge text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">
                  {tr("Timestamp")}
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {tr("Plan")}
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {tr("Actor")}
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {tr("Change type")}
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {tr("Old value")}
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  {tr("New value")}
                </th>
              </tr>
            </thead>
            <tbody>
              {state.entries.map((entry) => (
                <tr
                  key={entry.event_id}
                  className="border-b border-edge last:border-0"
                >
                  <td className="py-2 pr-3 tabular-nums">
                    {new Date(entry.timestamp * 1000).toLocaleString()}
                  </td>
                  <td className="py-2 pr-3">
                    {tr("Plan #{0}", { "0": entry.plan_id })}
                  </td>
                  <td className="py-2 pr-3 font-mono text-xs">
                    <AddressDisplay value={entry.actor} />
                  </td>
                  <td className="py-2 pr-3 font-medium">
                    {entry.change_type}
                  </td>
                  <td className="py-2 pr-3 text-muted">
                    {entry.old_value || "—"}
                  </td>
                  <td className="py-2 pr-3 font-medium">
                    {entry.new_value || "—"}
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
