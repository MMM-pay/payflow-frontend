import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("PWA Installability & Configuration", () => {
  it("includes a valid W3C web app manifest with standalone display and required icons", () => {
    const manifestPath = path.join(process.cwd(), "public", "manifest.webmanifest");
    expect(fs.existsSync(manifestPath)).toBe(true);

    const content = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    expect(content.name).toBe("Payflow");
    expect(content.short_name).toBe("Payflow");
    expect(content.display).toBe("standalone");
    expect(content.start_url).toBe("./");
    expect(content.background_color).toBeTruthy();
    expect(content.theme_color).toBeTruthy();

    expect(Array.isArray(content.icons)).toBe(true);
    const sizes = content.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");

    // Icons exist on disk
    expect(fs.existsSync(path.join(process.cwd(), "public", "icon-192.png"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "public", "icon-512.png"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "public", "icon-maskable-192.png"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "public", "icon-maskable-512.png"))).toBe(true);
    expect(fs.existsSync(path.join(process.cwd(), "public", "icon.svg"))).toBe(true);
  });

  it("service worker never caches Soroban RPC, Horizon, or API requests", () => {
    const swPath = path.join(process.cwd(), "public", "sw.js");
    expect(fs.existsSync(swPath)).toBe(true);

    const swCode = fs.readFileSync(swPath, "utf8");

    // Verifies strict cache bypassing logic
    expect(swCode).toContain("/rpc");
    expect(swCode).toContain("/soroban");
    expect(swCode).toContain("/horizon");
    expect(swCode).toContain("/api");

    // Verifies only GET requests are candidate for cache
    expect(swCode).toContain('request.method !== "GET"');

    // Verifies cross-origin requests (e.g. testnet Soroban RPC, Horizon) are never cached
    expect(swCode).toContain("url.origin !== self.location.origin");
  });

  it("handles opt-in charge reminders without touching the API cache", () => {
    const swCode = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");

    // The account page sends the schedule computed from mandate state.
    expect(swCode).toContain("payflow-reminders-sync");
    // Where available, the OS trigger survives the page being closed.
    expect(swCode).toContain("TimestampTrigger");
    expect(swCode).toContain("showTrigger");
    // Clicking the reminder opens the account page through the base path scope.
    expect(swCode).toContain("notificationclick");
    expect(swCode).toContain("account/");
  });

  it("caches the plan catalogue for offline browsing with stale-while-revalidate (issue #536)", () => {
    const swCode = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");

    // A dedicated plan cache is kept separate from the app-shell cache.
    expect(swCode).toContain("PLAN_CACHE_NAME");
    expect(swCode).toContain("payflow-plan-catalogue");

    // The plan-catalogue paths are classified separately.
    expect(swCode).toContain("isPlanCataloguePath");
    expect(swCode).toContain("/subscribe");
    expect(swCode).toContain("/plans");

    // Plan shell URLs are pre-cached at install time.
    expect(swCode).toContain("precachePlanShell");
    expect(swCode).toContain("PLAN_SHELL_URLS");

    // Stale-while-revalidate: serve cached, refresh in background.
    expect(swCode).toContain("Serve cached immediately");

    // The plan-cache cache key survives activate (not pruned with old shell caches).
    expect(swCode).toContain("key !== PLAN_CACHE_NAME");
  });
});
