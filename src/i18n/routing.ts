/**
 * URL-based locale routing for the static-export app.
 *
 * Because the app uses `output: "export"`, Next.js's built-in i18n routing
 * (which requires a server) is unavailable. Instead, the locale is carried in
 * the URL as a `lang` search parameter: `/subscribe?lang=fr`. The default
 * locale (`en`) is served without any parameter, keeping canonical English
 * URLs clean.
 *
 * On the first visit (no stored preference, no URL parameter), the locale is
 * inferred from the browser's `navigator.languages` list. The selection is
 * then written to localStorage and reflected in the URL so the page is
 * shareable with the detected language.
 */

import { isLocale, LOCALE_STORAGE_KEY } from "./provider";
import type { Locale } from "./format";

const SUPPORTED: readonly Locale[] = ["en", "fr", "de", "ar"];

/** Returns the locale encoded in the URL's `lang` search parameter, or null. */
export function localeFromUrl(search: string): Locale | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get("lang");
    return isLocale(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Infers the best supported locale from `navigator.languages`.
 * Returns `"en"` when nothing matches.
 */
export function detectBrowserLocale(languages: readonly string[]): Locale {
  for (const tag of languages) {
    // Strip region: "fr-CA" → "fr"
    const base = tag.split("-")[0]?.toLowerCase() ?? "";
    const found = SUPPORTED.find((l) => l === base);
    if (found) return found;
  }
  return "en";
}

/**
 * Builds a copy of the given URL with the `lang` parameter set, or removed
 * when the locale is `"en"` (the default).
 */
export function urlWithLocale(href: string, locale: Locale): string {
  try {
    const url = new URL(href);
    if (locale === "en") {
      url.searchParams.delete("lang");
    } else {
      url.searchParams.set("lang", locale);
    }
    return url.toString();
  } catch {
    return href;
  }
}

/**
 * Resolves the initial locale in this order:
 *
 * 1. URL `lang` parameter (highest priority — user followed a shared link).
 * 2. `localStorage` value from a previous visit.
 * 3. Browser `Accept-Language` list (first visit only).
 * 4. `"en"` as the final fallback.
 */
export function resolveInitialLocale(
  search: string,
  stored: string | null,
  browserLanguages: readonly string[],
): Locale {
  const fromUrl = localeFromUrl(search);
  if (fromUrl) return fromUrl;
  if (isLocale(stored)) return stored;
  return detectBrowserLocale(browserLanguages);
}

/**
 * Reads the current locale from the runtime environment and returns it.
 * Safe to call in a browser `useEffect`; never call during SSR/SSG.
 */
export function readInitialLocale(): Locale {
  const stored = (() => {
    try {
      return window.localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      return null;
    }
  })();
  return resolveInitialLocale(
    window.location.search,
    stored,
    navigator.languages ?? [navigator.language ?? "en"],
  );
}
