import { rateVital, telemetryEndpoint, type VitalName } from "./telemetry";

/**
 * Web Vitals reporting for Next's `useReportWebVitals`.
 *
 * Default builds send nothing: there is no endpoint unless
 * `NEXT_PUBLIC_TELEMETRY_URL` (or an explicitly passed endpoint) is set.
 * Development builds always log the sample to the console so a regression is
 * visible without any network service. When an endpoint is configured, the
 * same sample is posted there as JSON, with the same `sendBeacon` then
 * keepalive `fetch` fallback the deferred telemetry client uses.
 *
 * Keeping the decision logic here as pure functions makes the default
 * "nothing sent" guarantee testable without rendering React or loading Next.
 */
export const TRACKED_VITALS: readonly VitalName[] = ["LCP", "CLS", "INP", "FCP", "TTFB"];

export interface ReportedVital {
  name: string;
  value: number;
  rating?: string;
  id?: string;
  navigationType?: string;
}

export interface VitalReportOptions {
  /** Defaults to `process.env.NODE_ENV === "development"`. */
  development?: boolean;
  /** `undefined` reads the optional env endpoint; `null` disables sending. */
  endpoint?: string | null;
  log?: (line: string) => void;
  send?: (endpoint: string, body: string) => void;
}

export function isTrackedVital(name: string): name is VitalName {
  return (TRACKED_VITALS as readonly string[]).includes(name);
}

/** Only http(s) endpoints are ever posted to. */
export function validVitalEndpoint(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function formatVital(metric: ReportedVital): string {
  const rating = metric.rating ?? (isTrackedVital(metric.name) ? rateVital(metric.name, metric.value) : "unknown");
  const value = metric.name === "CLS" ? metric.value.toFixed(3) : `${Math.round(metric.value)} ms`;
  return `[web-vitals] ${metric.name}: ${value} (${rating})`;
}

function defaultSend(endpoint: string, body: string): void {
  if (typeof window === "undefined") return;
  const beacon = window.navigator?.sendBeacon;
  if (typeof beacon === "function") {
    try {
      if (beacon.call(window.navigator, endpoint, new Blob([body], { type: "text/plain;charset=UTF-8" }))) return;
    } catch {
      // Fall through to fetch below.
    }
  }
  if (typeof window.fetch === "function") {
    void window
      .fetch(endpoint, {
        method: "POST",
        body,
        keepalive: true,
        headers: { "content-type": "text/plain;charset=UTF-8" },
      })
      .catch(() => undefined);
  }
}

/**
 * Report one Web Vitals sample. Ignores unknown names and invalid values:
 * a cancelled observer must not produce a misleading zero.
 */
export function reportVital(metric: ReportedVital, options: VitalReportOptions = {}): void {
  if (!isTrackedVital(metric.name)) return;
  if (!Number.isFinite(metric.value) || metric.value < 0) return;

  const development = options.development ?? process.env.NODE_ENV === "development";
  const endpoint = validVitalEndpoint(
    options.endpoint !== undefined ? options.endpoint : telemetryEndpoint(),
  );

  if (development) (options.log ?? console.info)(formatVital(metric));
  if (!endpoint) return;

  const rating = metric.rating ?? rateVital(metric.name, metric.value);
  const page = typeof window === "undefined" ? "" : window.location.pathname.split(/[?#]/, 1)[0];
  const body = JSON.stringify({
    name: metric.name,
    value: metric.value,
    rating,
    ...(metric.id ? { id: metric.id } : {}),
    ...(metric.navigationType ? { navigationType: metric.navigationType } : {}),
    ...(page ? { page } : {}),
  });
  (options.send ?? defaultSend)(endpoint, body);
}
