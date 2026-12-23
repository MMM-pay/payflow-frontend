// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfettiCelebration } from "@/components/ConfettiCelebration";
import { FIRST_SUB_KEY } from "@/lib/first-subscription";

beforeEach(() => {
  window.localStorage.clear();
  // jsdom does not implement canvas; provide a minimal stub.
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    fillRect: vi.fn(),
    set fillStyle(_: string) {},
    get fillStyle() { return ""; },
    set globalAlpha(_: number) {},
    get globalAlpha() { return 1; },
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  // Stub requestAnimationFrame to run once immediately so tests don't hang.
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(performance.now() + 4000); // past DURATION_MS, so the loop exits
    return 0;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});

describe("ConfettiCelebration", () => {
  it("renders a canvas element", () => {
    const { container } = render(<ConfettiCelebration />);
    const canvas = container.querySelector("canvas");
    expect(canvas).not.toBeNull();
  });

  it("sets aria-hidden on the canvas so screen readers skip it", () => {
    const { container } = render(<ConfettiCelebration />);
    const canvas = container.querySelector("canvas");
    expect(canvas?.getAttribute("aria-hidden")).toBe("true");
  });

  it("calls onDone after the animation finishes", () => {
    const onDone = vi.fn();
    render(<ConfettiCelebration onDone={onDone} />);
    expect(onDone).toHaveBeenCalled();
  });

  it("marks the first-subscription flag in localStorage on mount", () => {
    render(<ConfettiCelebration />);
    expect(window.localStorage.getItem(FIRST_SUB_KEY)).toBe("true");
  });
});
