"use client";

import { useI18n } from "@/i18n/provider";
import { useEffect, useState, useMemo, useRef, useId } from "react";
import { api, type ApiPlan, type ApiMandate } from "@/lib/api";
import { config } from "@/lib/config";
import { planMatchesQuery, planDisplayName } from "@/lib/plans";
import { useWallet } from "@/lib/wallet";

export interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  href: string;
  category: "plans" | "mandates";
}

export function GlobalSearchPalette() {
  const { t: tr } = useI18n();
  const { address } = useWallet();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [plans, setPlans] = useState<ApiPlan[] | null>(null);
  const [mandates, setMandates] = useState<ApiMandate[] | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === "Escape" && isOpen) {
        setIsOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 50);
      if (!plans) {
        setLoading(true);
        void (async () => {
          try {
            const [plansRes, mandatesRes] = await Promise.all([
              api.plans(),
              address ? api.mandates(address) : Promise.resolve(null),
            ]);
            const loadedPlans = plansRes
              ? plansRes.plans
              : await (await import("@/lib/chain")).chainPlans(config.readSource);
            setPlans(loadedPlans);
            setMandates(mandatesRes ? mandatesRes.mandates : []);
          } catch {
            setPlans([]);
            setMandates([]);
          } finally {
            setLoading(false);
          }
        })();
      }
    } else {
      setQuery("");
      setActiveIndex(0);
    }
  }, [isOpen, address, plans]);

  const results: SearchResultItem[] = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const items: SearchResultItem[] = [];

    if (plans) {
      for (const plan of plans) {
        if (
          trimmed === "" ||
          planMatchesQuery(plan, trimmed) ||
          plan.merchant.toLowerCase().includes(trimmed)
        ) {
          items.push({
            id: `plan-${plan.id}`,
            title: planDisplayName(plan),
            subtitle: `${tr("Merchant")}: ${plan.merchant}`,
            href: `/plans/${plan.id}`,
            category: "plans",
          });
        }
      }
    }

    if (mandates) {
      for (const mandate of mandates) {
        const planName = plans?.find((p) => p.id === mandate.plan_id)?.name || `Plan #${mandate.plan_id}`;
        if (
          trimmed === "" ||
          planName.toLowerCase().includes(trimmed) ||
          mandate.merchant.toLowerCase().includes(trimmed) ||
          String(mandate.id).includes(trimmed)
        ) {
          items.push({
            id: `mandate-${mandate.id}`,
            title: `${planName} (#${mandate.id})`,
            subtitle: `${tr("Merchant")}: ${mandate.merchant}`,
            href: `/mandates?id=${mandate.id}`,
            category: "mandates",
          });
        }
      }
    }

    return items;
  }, [plans, mandates, query, tr]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen) return null;

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (results.length ? (i + 1) % results.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = results[activeIndex];
      if (target) {
        setIsOpen(false);
        window.location.href = target.href;
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr("Global Search")}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-20 backdrop-blur-sm"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-2xl dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded={true}
            aria-controls={listId}
            aria-autocomplete="list"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr("Search plans and mandates (Cmd+K)")}
            className="w-full bg-transparent text-lg outline-none text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
          />
        </div>
        <div
          id={listId}
          role="feed"
          aria-label={tr("Search results")}
          className="max-h-96 overflow-y-auto p-2"
        >
          {loading && (
            <div className="py-8 text-center text-sm text-zinc-500">{tr("Loading...")}</div>
          )}
          {!loading && results.length === 0 && (
            <div className="py-8 text-center text-sm text-zinc-500">{tr("No results found")}</div>
          )}
          {!loading &&
            results.map((item, index) => {
              const active = index === activeIndex;
              return (
                <div
                  key={item.id}
                  id={`${listId}-${index}`}
                  role="article"
                  tabIndex={0}
                  aria-selected={active}
                  className={`flex cursor-pointer items-center justify-between rounded-lg px-3 py-2.5 text-sm ${
                    active
                      ? "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100"
                      : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                  }`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => {
                    setIsOpen(false);
                    window.location.href = item.href;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setIsOpen(false);
                      window.location.href = item.href;
                    }
                  }}
                >
                  <div>
                    <div className="font-medium">{item.title}</div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">{item.subtitle}</div>
                  </div>
                  <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[10px] uppercase font-semibold text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300">
                    {item.category}
                  </span>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
