// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  FIRST_SUB_KEY,
  hasFirstSubscriptionBeenCelebrated,
  markFirstSubscriptionCelebrated,
  shouldShowConfetti,
} from "@/lib/first-subscription";

beforeEach(() => {
  window.localStorage.clear();
});

describe("hasFirstSubscriptionBeenCelebrated", () => {
  it("returns false when the flag has not been set", () => {
    expect(hasFirstSubscriptionBeenCelebrated()).toBe(false);
  });

  it("returns true after the flag is set", () => {
    window.localStorage.setItem(FIRST_SUB_KEY, "true");
    expect(hasFirstSubscriptionBeenCelebrated()).toBe(true);
  });

  it("returns false for any value other than 'true'", () => {
    window.localStorage.setItem(FIRST_SUB_KEY, "1");
    expect(hasFirstSubscriptionBeenCelebrated()).toBe(false);
  });
});

describe("markFirstSubscriptionCelebrated", () => {
  it("persists the flag to localStorage", () => {
    markFirstSubscriptionCelebrated();
    expect(window.localStorage.getItem(FIRST_SUB_KEY)).toBe("true");
  });

  it("is idempotent — calling it twice still results in a single stored value", () => {
    markFirstSubscriptionCelebrated();
    markFirstSubscriptionCelebrated();
    expect(window.localStorage.getItem(FIRST_SUB_KEY)).toBe("true");
  });
});

describe("shouldShowConfetti", () => {
  it("returns true before the first celebration", () => {
    expect(shouldShowConfetti()).toBe(true);
  });

  it("returns false after the flag has been marked", () => {
    markFirstSubscriptionCelebrated();
    expect(shouldShowConfetti()).toBe(false);
  });
});
