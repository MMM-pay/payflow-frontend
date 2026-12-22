import { afterEach, describe, expect, it, vi } from "vitest";
import { formatVital, isTrackedVital, reportVital, validVitalEndpoint } from "@/lib/vitals";

afterEach(() => vi.unstubAllEnvs());

describe("Web Vitals reporting (#182)", () => {
  it("sends nothing by default and logs nothing outside development", () => {
    vi.stubEnv("NEXT_PUBLIC_TELEMETRY_URL", "");
    const send = vi.fn();
    const log = vi.fn();
    reportVital({ name: "LCP", value: 1200 }, { development: false, send, log });
    expect(send).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it("logs LCP, CLS and INP to the console in development without sending when no endpoint is set", () => {
    const send = vi.fn();
    const lines: string[] = [];
    reportVital({ name: "LCP", value: 2500 }, { development: true, endpoint: null, send, log: (line) => lines.push(line) });
    reportVital({ name: "CLS", value: 0.05 }, { development: true, endpoint: null, send, log: (line) => lines.push(line) });
    reportVital({ name: "INP", value: 120 }, { development: true, endpoint: null, send, log: (line) => lines.push(line) });
    expect(lines).toEqual([
      "[web-vitals] LCP: 2500 ms (good)",
      "[web-vitals] CLS: 0.050 (good)",
      "[web-vitals] INP: 120 ms (good)",
    ]);
    expect(send).not.toHaveBeenCalled();
  });

  it("posts a sample to the configured endpoint and keeps the payload small", () => {
    const send = vi.fn();
    reportVital(
      { name: "LCP", value: 4200, rating: "poor", id: "v1-123", navigationType: "navigate" },
      { development: false, endpoint: "https://vitals.example.test/collect", send },
    );
    expect(send).toHaveBeenCalledOnce();
    const [endpoint, body] = send.mock.calls[0]!;
    expect(endpoint).toBe("https://vitals.example.test/collect");
    const payload = JSON.parse(body as string) as Record<string, unknown>;
    expect(payload).toMatchObject({
      name: "LCP",
      value: 4200,
      rating: "poor",
      id: "v1-123",
      navigationType: "navigate",
    });
  });

  it("ignores unknown names, negative values and non-http endpoints", () => {
    const send = vi.fn();
    reportVital({ name: "FID", value: 10 }, { development: false, endpoint: "https://vitals.example.test", send });
    reportVital({ name: "CLS", value: -1 }, { development: false, endpoint: "https://vitals.example.test", send });
    reportVital({ name: "CLS", value: Number.NaN }, { development: false, endpoint: "https://vitals.example.test", send });
    reportVital({ name: "INP", value: 10 }, { development: false, endpoint: "javascript:alert(1)", send });
    expect(send).not.toHaveBeenCalled();
    expect(isTrackedVital("LCP")).toBe(true);
    expect(isTrackedVital("FID")).toBe(false);
    expect(validVitalEndpoint("http://localhost:4000/vitals")).toBe("http://localhost:4000/vitals");
    expect(validVitalEndpoint("ftp://example.test/vitals")).toBeNull();
  });

  it("formats ratings against the published thresholds", () => {
    expect(formatVital({ name: "CLS", value: 0.3 })).toBe("[web-vitals] CLS: 0.300 (poor)");
    expect(formatVital({ name: "INP", value: 350 })).toBe("[web-vitals] INP: 350 ms (needs-improvement)");
    expect(formatVital({ name: "TTFB", value: 100 })).toBe("[web-vitals] TTFB: 100 ms (good)");
  });
});
