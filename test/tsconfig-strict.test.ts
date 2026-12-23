import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Issue #190: stricter TypeScript settings. The typechecker is the real gate;
 * this test keeps the two flags from being removed by accident.
 */
describe("tsconfig strictness", () => {
  const raw = readFileSync(
    fileURLToPath(new URL("../tsconfig.json", import.meta.url)),
    "utf8",
  );
  const config = JSON.parse(raw) as {
    compilerOptions: Record<string, unknown>;
  };

  it("enables strict mode, noUncheckedIndexedAccess and exactOptionalPropertyTypes", () => {
    expect(config.compilerOptions.strict).toBe(true);
    expect(config.compilerOptions.noUncheckedIndexedAccess).toBe(true);
    expect(config.compilerOptions.exactOptionalPropertyTypes).toBe(true);
  });
});
