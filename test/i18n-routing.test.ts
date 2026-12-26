import { describe, expect, it } from "vitest";
import {
  localeFromUrl,
  detectBrowserLocale,
  urlWithLocale,
  resolveInitialLocale,
} from "@/i18n/routing";

describe("localeFromUrl", () => {
  it("extracts a valid locale from ?lang=fr", () => {
    expect(localeFromUrl("?lang=fr")).toBe("fr");
    expect(localeFromUrl("?lang=de")).toBe("de");
    expect(localeFromUrl("?lang=ar")).toBe("ar");
    expect(localeFromUrl("?lang=en")).toBe("en");
  });

  it("returns null for missing or invalid lang params", () => {
    expect(localeFromUrl("")).toBeNull();
    // "es" is a supported locale now; "it" stands in for an unsupported one.
    expect(localeFromUrl("?lang=it")).toBeNull();
    expect(localeFromUrl("?lang=")).toBeNull();
    expect(localeFromUrl("?other=fr")).toBeNull();
  });
});

describe("detectBrowserLocale", () => {
  it("maps supported language tags to locales", () => {
    expect(detectBrowserLocale(["fr-CA", "en-US"])).toBe("fr");
    expect(detectBrowserLocale(["de-DE"])).toBe("de");
    expect(detectBrowserLocale(["ar"])).toBe("ar");
    expect(detectBrowserLocale(["en-GB"])).toBe("en");
  });

  it("falls back to en for unsupported tags", () => {
    expect(detectBrowserLocale(["es-MX", "it"])).toBe("en");
    expect(detectBrowserLocale([])).toBe("en");
  });

  it("matches the first supported language in the list", () => {
    expect(detectBrowserLocale(["zh", "fr", "en"])).toBe("fr");
  });
});

describe("urlWithLocale", () => {
  it("adds ?lang for non-default locales", () => {
    expect(urlWithLocale("https://example.com/subscribe", "fr")).toBe(
      "https://example.com/subscribe?lang=fr",
    );
    expect(urlWithLocale("https://example.com/subscribe?foo=1", "de")).toBe(
      "https://example.com/subscribe?foo=1&lang=de",
    );
  });

  it("removes ?lang for the default locale en", () => {
    expect(urlWithLocale("https://example.com/subscribe?lang=fr", "en")).toBe(
      "https://example.com/subscribe",
    );
  });

  it("returns href unchanged on parse failure", () => {
    expect(urlWithLocale("not-a-url", "fr")).toBe("not-a-url");
  });
});

describe("resolveInitialLocale", () => {
  it("URL param wins over storage and browser", () => {
    expect(resolveInitialLocale("?lang=de", "fr", ["en-US"])).toBe("de");
  });

  it("stored preference wins over browser when no URL param", () => {
    expect(resolveInitialLocale("", "fr", ["en-US"])).toBe("fr");
  });

  it("browser language is used on first visit", () => {
    expect(resolveInitialLocale("", null, ["ar", "en"])).toBe("ar");
  });

  it("falls back to en when nothing matches", () => {
    expect(resolveInitialLocale("", null, ["es", "zh"])).toBe("en");
  });

  it("ignores invalid stored values", () => {
    expect(resolveInitialLocale("", "invalid", ["de"])).toBe("de");
  });
});
