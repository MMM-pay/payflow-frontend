"use client";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import * as money from "@/lib/format";
import * as localized from "./format";
import { presentation } from "./presentation";
import { createTranslation, translateMessage } from "./translate";
import { readInitialLocale, urlWithLocale } from "./routing";
export const LOCALE_STORAGE_KEY = "payflow.locale";
export const isLocale = (value: unknown): value is localized.Locale => value === "en" || value === "fr" || value === "de" || value === "es" || value === "ar" || value === "pt";
function makeValue(locale: localized.Locale, setLocale: (value: localized.Locale) => void) {
  return {
    ...presentation(locale),
    formatTokenValue: (raw: string | bigint, digits?: number, decimals?: number) => localized.formatTokenValue(raw, locale, digits, decimals),
    formatUsdString: (value: string) => localized.formatUsdString(value, locale),
    formatCurrency: (minor: string | bigint, currency: string, decimals = 2) => localized.formatCurrencyValue(minor, currency, locale, decimals),
    dir: localized.direction(locale), isRtl: localized.isRtlLocale(locale),
    locale, localeTag: localized.localeTag(locale), setLocale, t: createTranslation(locale),
    translateMessage: (value: string) => translateMessage(locale, value),
    formatNumber: (value: number | bigint) => localized.formatNumber(value, locale),
    formatAmount: (raw: string | bigint, meta?: money.TokenMeta, digits?: number) => localized.formatAmount(raw, locale, meta, digits),
    formatDate: (seconds: number) => localized.formatDate(seconds, locale),
    formatExactTime: (seconds: number) => localized.formatExactTime(seconds, locale),
    formatWhen: (seconds: number, now?: number) => localized.formatWhen(seconds, locale, now),
    formatPeriod: (seconds: number) => localized.formatPeriod(seconds, locale),
    formatFeeBps: (bps: number) => localized.formatFeeBps(bps, locale),
    parseAmount: (input: string, decimals?: number) => money.parseAmount(input, decimals, localized.localeTag(locale)),
    checkAmount: (input: string, decimals?: number) => money.checkAmount(input, decimals, localized.localeTag(locale)),
    amountError: (input: string, decimals?: number) => money.amountError(input, decimals, localized.localeTag(locale)),
  };
}
const Context = createContext(makeValue("en", () => {}));
export function I18nProvider({ children }: { children: ReactNode }) {
  // The initial render always matches the English static export. Restore only after hydration.
  const [locale, setLocaleState] = useState<localized.Locale>("en");
  useEffect(() => {
    // On first render after hydration, resolve locale from URL param, stored
    // preference, or browser Accept-Language — in that order of priority.
    const initial = readInitialLocale();
    setLocaleState(initial);
    function onStorage(event: StorageEvent) {
      if (event.key === LOCALE_STORAGE_KEY || event.key === null) setLocaleState(isLocale(event.newValue) ? event.newValue : "en");
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
    // Mirroring the document is what makes Tailwind's logical utilities and
    // the browser's own form/table layout follow the reader's direction.
    document.documentElement.dir = localized.direction(locale);
    document.title = createTranslation(locale)("Payflow — recurring payments on Stellar");
  }, [locale]);
  const value = useMemo(() => makeValue(locale, next => {
    if (!isLocale(next)) return;
    setLocaleState(next);
    try { window.localStorage.setItem(LOCALE_STORAGE_KEY, next); } catch { /* Storage is optional. */ }
    // Reflect the new locale in the URL so the page is shareable with the
    // chosen language. English is the default and needs no parameter.
    try {
      const updated = urlWithLocale(window.location.href, next);
      if (updated !== window.location.href) window.history.replaceState(null, "", updated);
    } catch { /* History API may be unavailable in some embeddings. */ }
  }), [locale]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useI18n() { return useContext(Context); }
