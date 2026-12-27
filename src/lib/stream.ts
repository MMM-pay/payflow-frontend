"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type StreamEvent } from "./api";

/**
 * Options for the SSE stream hook.
 */
export interface UseStreamOptions {
  /** The wallet address to stream updates for. */
  address: string | null;
  /** Whether the address is a subscriber or merchant. */
  role: "subscriber" | "merchant";
  /** Called when a stream event is received. */
  onEvent: (event: StreamEvent) => void;
  /** Whether the stream should be active. */
  enabled?: boolean;
}

export interface StreamUpdate {
  address: string;
  role: "subscriber" | "merchant";
  event: StreamEvent;
}

/** Maximum number of replayed-event keys kept for de-duplication. */
const SEEN_EVENT_LIMIT = 500;

/**
 * Stable key for a stream event. The backend can replay events after a
 * reconnect; the same event must not be delivered twice.
 */
export function streamEventKey(event: StreamEvent): string {
  const chargeId =
    event.type === "charge" ? event.charge.tx_hash : "";
  return `${event.type}:${event.mandate_id}:${event.timestamp}:${chargeId}`;
}

const streamListeners = new Set<(update: StreamUpdate) => void>();

export function subscribeToStreamEvents(
  listener: (update: StreamUpdate) => void,
): () => void {
  streamListeners.add(listener);
  return () => streamListeners.delete(listener);
}

/**
 * Manages an SSE connection to the backend with automatic reconnection
 * and tab visibility handling.
 *
 * - Opens the stream when `enabled` is true and `address` is set
 * - Reconnects with exponential backoff on disconnect
 * - Closes the stream when the tab is hidden
 * - Does nothing when the API is not configured (contract-only mode)
 */
export function useStream({
  address,
  role,
  onEvent,
  enabled = true,
}: UseStreamOptions): { connected: boolean; error: string | null } {
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const visibilityListenerRef = useRef<((event: Event) => void) | null>(null);

  // Refs for callbacks that call each other (avoid circular deps)
  const openRef = useRef<(() => void) | null>(null);
  const scheduleReconnectRef = useRef<(() => void) | null>(null);
  // Event keys already delivered for the current address and role, so an
  // EventSource replay after a reconnect does not duplicate a row.
  const seenEventsRef = useRef<Set<string>>(new Set());

  // Close the connection and clear timers, but keep the visibility listener.
  const closeConnection = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
      setConnected(false);
    }
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    reconnectAttemptRef.current = 0;
  }, []);

  // Clean up on unmount or when address/role/enabled changes
  const close = useCallback(() => {
    closeConnection();
    const listener = visibilityListenerRef.current;
    if (listener) {
      document.removeEventListener("visibilitychange", listener);
      visibilityListenerRef.current = null;
    }
  }, [closeConnection]);

  // Handle visibility change: close stream when tab is hidden, reopen when visible
  const handleVisibilityChange = useCallback((_event: Event) => {
    void _event; // suppress unused warning
    if (document.visibilityState === "hidden") {
      // Close the connection but keep the listener, so a visible tab can
      // reopen the stream.
      closeConnection();
    } else if (enabled && address && api.isConfigured() && !eventSourceRef.current) {
      // Reopen when tab becomes visible again
      openRef.current?.();
    }
  }, [address, enabled, closeConnection]);

  // Schedule a reconnect with exponential backoff
  const scheduleReconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) return; // already scheduled

    const attempt = reconnectAttemptRef.current;
    const delayMs = Math.min(250 * 2 ** attempt, 10_000); // 250ms, 500ms, 1s, 2s... max 10s
    const jitter = Math.random() * delayMs;
    const totalDelay = delayMs + jitter;

    reconnectTimeoutRef.current = setTimeout(() => {
      reconnectTimeoutRef.current = null;
      reconnectAttemptRef.current += 1;
      openRef.current?.();
    }, totalDelay);
  }, []);

  // The two callback refs are mirrored in effects, not written during render
  // (react-hooks/refs). Every consumer — the timers, the EventSource handlers
  // and the open/close effect at the bottom of this hook — runs after effects
  // flush, and these effects are declared before that one, so mount order is
  // unchanged.
  useEffect(() => {
    scheduleReconnectRef.current = scheduleReconnect;
  }, [scheduleReconnect]);

  // Open the SSE connection
  const openConnection = useCallback(() => {
    if (!address || !enabled || !api.isConfigured()) return;

    const es = api.stream(address, role);
    if (!es) {
      setError("EventSource not available");
      return;
    }

    eventSourceRef.current = es;

    es.onopen = () => {
      setConnected(true);
      setError(null);
      reconnectAttemptRef.current = 0;
    };

    es.onmessage = (evt) => {
      let event: StreamEvent;
      try {
        event = JSON.parse(evt.data) as StreamEvent;
      } catch {
        // Ignore malformed messages
        return;
      }
      if (!event || typeof event !== "object" || typeof event.type !== "string") {
        return;
      }
      const key = streamEventKey(event);
      const seen = seenEventsRef.current;
      if (seen.has(key)) return;
      seen.add(key);
      if (seen.size > SEEN_EVENT_LIMIT) {
        const oldest = seen.values().next().value;
        if (oldest !== undefined) seen.delete(oldest);
      }
      onEvent(event);
      streamListeners.forEach((listener) => listener({ address, role, event }));
    };

    es.onerror = () => {
      // EventSource fires onerror for both connection errors and when the
      // server closes the connection. We treat both as a disconnect and
      // schedule a reconnect unless the stream was intentionally closed.
      if (eventSourceRef.current === es) {
        setConnected(false);
        es.close();
        eventSourceRef.current = null;

        if (enabled && address && api.isConfigured()) {
          scheduleReconnectRef.current?.();
        }
      }
    };
  }, [address, role, enabled, onEvent]);
  useEffect(() => {
    openRef.current = openConnection;
  }, [openConnection]);

  // A different address or role is a different stream: replayed events from
  // the previous one must not suppress this one's events.
  useEffect(() => {
    seenEventsRef.current = new Set();
  }, [address, role]);

  // Open/close based on enabled, address, and API configuration
  useEffect(() => {
    if (enabled && address && api.isConfigured()) {
      openRef.current?.();

      // Listen for visibility changes
      visibilityListenerRef.current = handleVisibilityChange;
      document.addEventListener("visibilitychange", handleVisibilityChange);
    } else {
      close();
    }

    return () => {
      close();
      const listener = visibilityListenerRef.current;
      if (listener) {
        document.removeEventListener("visibilitychange", listener);
      }
    };
  }, [address, role, enabled, close, handleVisibilityChange]);

  return { connected, error };
}