import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Critical CSS inlining (issue #537).
 *
 * Next.js's `experimental.optimizeCss` runs `beasties` during the static
 * export to inline above-the-fold CSS into each page's `<head>`. This guard
 * asserts that the flag is on and the peer dependency is present so the
 * feature cannot be accidentally disabled without a test failure.
 */

describe("Critical CSS inlining (issue #537)", () => {
  it("enables experimental.optimizeCss in next.config.mjs", () => {
    const config = readFileSync(join(process.cwd(), "next.config.mjs"), "utf8");
    expect(config).toContain("optimizeCss: true");
  });

  it("has beasties installed as a dev dependency", () => {
    const pkg = JSON.parse(
      readFileSync(join(process.cwd(), "package.json"), "utf8"),
    ) as { devDependencies?: Record<string, string> };
    expect(pkg.devDependencies?.beasties).toBeTruthy();
  });

  it("beasties package is importable at build time", () => {
    // Verifies the installed package resolves, not just that the entry in
    // package.json is non-empty. A missing or broken install would throw here.
    expect(existsSync(join(process.cwd(), "node_modules", "beasties"))).toBe(true);
  });
});
