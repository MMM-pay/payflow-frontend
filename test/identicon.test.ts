import { describe, expect, it } from "vitest";
import { identiconFor } from "@/lib/identicon";

const ALICE = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHU";
const PHISH = "GCH5VHWNS24VI75HLDBHK4SSJ2E5XZA5IB6XEZTNE4BJH7AKZI6Z3MHV";

describe("identiconFor", () => {
  it("is deterministic for the same address", () => {
    expect(identiconFor(ALICE)).toEqual(identiconFor(ALICE));
  });

  it("changes when the address changes", () => {
    const a = identiconFor(ALICE);
    const b = identiconFor(PHISH);
    // With 25 cells and a 360-hue colour, two near-identical addresses must
    // still produce a visibly different pattern or colour.
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
  });

  it("mirrors cells left to right inside the grid", () => {
    const icon = identiconFor(ALICE);
    const filled = new Set(icon.cells.map((c) => `${c.x},${c.y}`));
    for (const cell of icon.cells) {
      expect(cell.x).toBeGreaterThanOrEqual(0);
      expect(cell.x).toBeLessThan(icon.size);
      expect(cell.y).toBeGreaterThanOrEqual(0);
      expect(cell.y).toBeLessThan(icon.size);
      expect(filled.has(`${icon.size - 1 - cell.x},${cell.y}`)).toBe(true);
    }
  });

  it("ignores surrounding whitespace and keeps a non-empty grid", () => {
    expect(identiconFor(`  ${ALICE}  `)).toEqual(identiconFor(ALICE));
    expect(identiconFor("").cells.length).toBeGreaterThan(0);
  });
});
