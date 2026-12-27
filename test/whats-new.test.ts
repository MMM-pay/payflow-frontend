import { describe, expect, it, vi } from "vitest";
import {
  WHATS_NEW_ENTRIES,
  WHATS_NEW_STORAGE_KEY,
  hasUnseenWhatsNew,
  latestWhatsNewVersion,
  parseWhatsNew,
  readSeenWhatsNewVersion,
  saveSeenWhatsNewVersion,
} from "@/lib/whats-new";

describe("what's new data", () => {
  it("ships at least one entry and finds the latest version", () => {
    expect(WHATS_NEW_ENTRIES.length).toBeGreaterThan(0);
    expect(latestWhatsNewVersion()).toBe(WHATS_NEW_ENTRIES[0]?.version);
    expect(latestWhatsNewVersion([])).toBeNull();
  });

  it("parses valid entries and skips malformed ones", () => {
    const entries = parseWhatsNew({
      entries: [
        {
          version: " 0.3.0 ",
          date: " 2027-01-01 ",
          title: " Better deposits ",
          changes: [" One change ", "", 42],
        },
        { version: "", title: "No version" },
        { version: "0.2.0", title: "No changes" },
        null,
      ],
    });
    expect(entries).toEqual([
      {
        version: "0.3.0",
        date: "2027-01-01",
        title: "Better deposits",
        changes: ["One change"],
      },
      { version: "0.2.0", date: "", title: "No changes", changes: [] },
    ]);
    expect(parseWhatsNew(null)).toEqual([]);
    expect(parseWhatsNew({ entries: "nope" })).toEqual([]);
  });
});

describe("what's new seen marker", () => {
  it("marks a current version unseen until it is stored", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    };

    expect(readSeenWhatsNewVersion(storage)).toBeNull();
    expect(hasUnseenWhatsNew(null, "0.2.0")).toBe(true);
    saveSeenWhatsNewVersion(storage, "0.2.0");
    expect(values.get(WHATS_NEW_STORAGE_KEY)).toBe("0.2.0");
    expect(readSeenWhatsNewVersion(storage)).toBe("0.2.0");
    expect(hasUnseenWhatsNew("0.2.0", "0.2.0")).toBe(false);
    expect(hasUnseenWhatsNew("0.1.0", "0.2.0")).toBe(true);
    expect(hasUnseenWhatsNew(null, null)).toBe(false);
  });

  it("keeps working when storage is unavailable or throws", () => {
    const broken = {
      getItem: vi.fn(() => {
        throw new Error("blocked");
      }),
      setItem: vi.fn(() => {
        throw new Error("blocked");
      }),
    };
    expect(readSeenWhatsNewVersion(null)).toBeNull();
    expect(readSeenWhatsNewVersion(broken)).toBeNull();
    expect(() => saveSeenWhatsNewVersion(broken, "0.2.0")).not.toThrow();
    expect(() => saveSeenWhatsNewVersion(null, "0.2.0")).not.toThrow();
  });
});
