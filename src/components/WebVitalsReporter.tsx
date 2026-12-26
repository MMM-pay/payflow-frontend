"use client";

import { useReportWebVitals } from "next/web-vitals";
import { reportVital } from "@/lib/vitals";

/**
 * Mounted once in the root layout. Next supplies LCP, CLS, INP, FCP and TTFB
 * samples through `useReportWebVitals`; `reportVital` decides whether to log
 * (development) and/or post to the optional configured endpoint.
 */
export function WebVitalsReporter() {
  useReportWebVitals((metric) => reportVital(metric));
  return null;
}
