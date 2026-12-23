// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useStream, streamEventKey, subscribeToStreamEvents } from "@/lib/stream";
import type { StreamEvent } from "@/lib/api";

const state = vi.hoisted(() => ({
  sources: [] as MockEventSource[],
  isConfigured: vi.fn(),
  stream: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api: {
    isConfigured: () => state.isConfigured(),
    stream: (address: string, role: string) => state.stream(address, role),
  },
}));

class MockEventSource {
  onopen: ((evt: Event) => void) | null = null;
  onmessage: ((evt: MessageEvent) => void) | null = null;
  onerror: ((evt: Event) => void) | null = null;
  close = vi.fn();
  url: string;

  constructor(url: string) {
    this.url = url;
  }

  open() {
    this.onopen?.(new Event("open"));
  }

  emit(data: string) {
    this.onmessage?.(new MessageEvent("message", { data }));
  }

  fail() {
    this.onerror?.(new Event("error"));
  }
}

function chargeEvent(id: number, txHash = `tx-${id}`, timestamp = 1700000000): StreamEvent {
  return {
    type: "charge",
    mandate_id: id,
    timestamp,
    charge: {
      tx_hash: txHash,
      mandate_id: id,
      amount: "1000000",
      fee: "10000",
      charges_made: 1,
      ledger: 100,
    },
  } as StreamEvent;
}

function statusEvent(id: number, status = "Paused", timestamp = 1700000001): StreamEvent {
  return {
    type: "mandate_status",
    mandate_id: id,
    timestamp,
    status,
    by: "subscriber",
  } as StreamEvent;
}

function setVisibility(value: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => value,
  });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  state.sources = [];
  state.isConfigured.mockReset().mockReturnValue(true);
  state.stream.mockReset().mockImplementation((address: string, role: string) => {
    const source = new MockEventSource(`/api/stream?${role}=${address}`);
    state.sources.push(source);
    return source;
  });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "visible",
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("streamEventKey", () => {
  it("keys events by type, mandate, timestamp and charge hash", () => {
    expect(streamEventKey(chargeEvent(1))).toBe("charge:1:1700000000:tx-1");
    expect(streamEventKey(chargeEvent(1, "tx-other"))).not.toBe(
      streamEventKey(chargeEvent(1)),
    );
    expect(streamEventKey(statusEvent(1))).toBe("mandate_status:1:1700000001:");
    expect(streamEventKey(chargeEvent(1))).not.toBe(streamEventKey(statusEvent(1)));
  });
});

describe("useStream", () => {
  it("does not open a stream in contract-only mode", () => {
    state.isConfigured.mockReturnValue(false);
    const { result } = renderHook(() =>
      useStream({ address: "G-A", role: "subscriber", onEvent: vi.fn() }),
    );
    expect(state.sources).toHaveLength(0);
    expect(result.current.connected).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it("opens when enabled, tracks connection state, and ignores malformed events", () => {
    const onEvent = vi.fn();
    const { result } = renderHook(() =>
      useStream({ address: "G-A", role: "subscriber", onEvent }),
    );
    expect(state.sources).toHaveLength(1);
    const source = state.sources[0]!;

    act(() => source.open());
    expect(result.current.connected).toBe(true);

    act(() => {
      source.emit("{ not json");
      source.emit(JSON.stringify(statusEvent(7)));
    });
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledWith(statusEvent(7));
  });

  it("reconnects with exponential backoff and jitter after an error", () => {
    // Jitter is random() * delay; random() = 0 makes the delay predictable.
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { result } = renderHook(() =>
      useStream({ address: "G-A", role: "subscriber", onEvent: vi.fn() }),
    );
    const first = state.sources[0]!;

    act(() => first.open());
    expect(result.current.connected).toBe(true);

    act(() => first.fail());
    expect(first.close).toHaveBeenCalled();
    expect(result.current.connected).toBe(false);
    expect(state.sources).toHaveLength(1);

    // First retry waits 250ms (not yet).
    act(() => vi.advanceTimersByTime(249));
    expect(state.sources).toHaveLength(1);
    act(() => vi.advanceTimersByTime(1));
    expect(state.sources).toHaveLength(2);
    const second = state.sources[1]!;

    // A second failure before opening waits 500ms.
    act(() => second.fail());
    act(() => vi.advanceTimersByTime(499));
    expect(state.sources).toHaveLength(2);
    act(() => vi.advanceTimersByTime(1));
    expect(state.sources).toHaveLength(3);
    const third = state.sources[2]!;

    // The delay doubles again to 1000ms.
    act(() => third.fail());
    act(() => vi.advanceTimersByTime(999));
    expect(state.sources).toHaveLength(3);
    act(() => vi.advanceTimersByTime(1));
    expect(state.sources).toHaveLength(4);
  });

  it("caps the reconnect delay at 10 seconds", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    renderHook(() =>
      useStream({ address: "G-A", role: "subscriber", onEvent: vi.fn() }),
    );
    // Repeated failures: 250, 500, 1000, 2000, 4000, 8000, then capped 10000.
    for (let i = 0; i < 7; i += 1) {
      const source = state.sources[state.sources.length - 1]!;
      act(() => source.fail());
      act(() => vi.advanceTimersByTime(10_000));
    }
    expect(state.sources).toHaveLength(8);

    // Next failure is capped at 10s, not 16s.
    act(() => state.sources[state.sources.length - 1]!.fail());
    act(() => vi.advanceTimersByTime(9_999));
    expect(state.sources).toHaveLength(8);
    act(() => vi.advanceTimersByTime(1));
    expect(state.sources).toHaveLength(9);
  });

  it("resets the backoff after a successful reconnect", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    renderHook(() =>
      useStream({ address: "G-A", role: "subscriber", onEvent: vi.fn() }),
    );

    act(() => state.sources[0]!.fail());
    act(() => vi.advanceTimersByTime(250));
    expect(state.sources).toHaveLength(2);
    const second = state.sources[1]!;
    act(() => second.open());

    // After a successful open, the next failure waits 250ms again.
    act(() => second.fail());
    act(() => vi.advanceTimersByTime(250));
    expect(state.sources).toHaveLength(3);
  });

  it("closes the stream while the tab is hidden and reopens when visible", () => {
    renderHook(() =>
      useStream({ address: "G-A", role: "subscriber", onEvent: vi.fn() }),
    );
    const first = state.sources[0]!;
    act(() => first.open());

    act(() => setVisibility("hidden"));
    expect(first.close).toHaveBeenCalledTimes(1);
    expect(state.sources).toHaveLength(1);

    act(() => setVisibility("visible"));
    expect(state.sources).toHaveLength(2);
    // No reconnect timer is pending while hidden, so no extra sources fire.
    act(() => vi.advanceTimersByTime(60_000));
    expect(state.sources).toHaveLength(2);
  });

  it("does not open a second stream when messages arrive after switching accounts", () => {
    const onEvent = vi.fn();
    const { rerender } = renderHook(
      ({ address }) => useStream({ address, role: "subscriber", onEvent }),
      { initialProps: { address: "G-A" } },
    );
    expect(state.sources).toHaveLength(1);
    rerender({ address: "G-B" });
    expect(state.sources).toHaveLength(2);
    expect(state.sources[0]!.close).toHaveBeenCalled();
  });

  it("does not deliver a replayed event twice after a reconnect", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const onEvent = vi.fn();
    renderHook(() =>
      useStream({ address: "G-A", role: "subscriber", onEvent }),
    );
    const first = state.sources[0]!;
    act(() => first.open());

    const event = chargeEvent(1);
    act(() => {
      first.emit(JSON.stringify(event));
      first.emit(JSON.stringify(event));
    });
    expect(onEvent).toHaveBeenCalledTimes(1);

    // Reconnect; the backend replays the same event plus a new one.
    act(() => {
      first.fail();
      vi.advanceTimersByTime(250);
    });
    const second = state.sources[1]!;
    const fresh = chargeEvent(1, "tx-2", 1700000002);
    act(() => {
      second.open();
      second.emit(JSON.stringify(event));
      second.emit(JSON.stringify(fresh));
    });
    expect(onEvent).toHaveBeenCalledTimes(2);
    expect(onEvent).toHaveBeenLastCalledWith(fresh);
  });

  it("delivers events to global listeners only once and unsubscribes cleanly", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToStreamEvents(listener);
    renderHook(() =>
      useStream({ address: "G-A", role: "subscriber", onEvent: vi.fn() }),
    );
    const source = state.sources[0]!;
    const event = chargeEvent(2);
    act(() => {
      source.open();
      source.emit(JSON.stringify(event));
      source.emit(JSON.stringify(event));
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ address: "G-A", role: "subscriber", event });
    unsubscribe();

    const after = chargeEvent(3);
    act(() => source.emit(JSON.stringify(after)));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
