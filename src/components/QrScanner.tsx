"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { extractScannedAddress } from "@/lib/qr-scan";

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

/**
 * Camera QR scanner for address fields.
 *
 * The camera is opened only when the reader presses the button, never on
 * mount. A code that does not contain a valid Stellar address is rejected with
 * a message and the camera closes, so a stray QR code cannot populate a field.
 * The scanner uses the browser's built-in BarcodeDetector when present and
 * explains the limitation otherwise rather than downloading a heavy fallback.
 */
export function QrScanner({
  onScan,
  label,
  className = "",
}: {
  onScan: (address: string) => void;
  /** Accessible name for the button, e.g. "Scan recipient QR code". */
  label?: string;
  className?: string;
}) {
  const { t: tr } = useI18n();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(false);

  const stop = useCallback(() => {
    activeRef.current = false;
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());
    const video = videoRef.current;
    if (video) video.srcObject = null;
  }, []);

  useEffect(() => stop, [stop]);

  const fail = useCallback(
    (message: string) => {
      stop();
      setOpen(false);
      setStarting(false);
      setError(tr(message));
    },
    [stop, tr],
  );

  const start = useCallback(async () => {
    setError(null);
    setStarting(true);
    setOpen(true);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setStarting(false);
      setOpen(false);
      setError(tr("Camera access is not available in this browser. Type the address instead."));
      return;
    }

    const Detector = (globalThis as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
      .BarcodeDetector;
    if (!Detector) {
      setStarting(false);
      setOpen(false);
      setError(tr("This browser cannot scan QR codes. Type the address instead."));
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
    } catch {
      setStarting(false);
      setOpen(false);
      setError(tr("Camera access was denied. Allow camera access or type the address instead."));
      return;
    }

    streamRef.current = stream;
    setStarting(false);
    activeRef.current = true;

    const video = videoRef.current;
    if (video) {
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // Some browsers reject play() without a user gesture; the stream is
        // still attached and detection can continue.
      }
    }

    const detector = new Detector({ formats: ["qr_code"] });
    const scanFrame = async () => {
      if (!activeRef.current) return;
      const target = videoRef.current;
      if (target && target.readyState >= 2) {
        try {
          const codes = await detector.detect(target);
          for (const code of codes) {
            if (typeof code.rawValue !== "string" || code.rawValue.trim() === "") continue;
            const address = extractScannedAddress(code.rawValue);
            if (!address) {
              fail("That QR code is not a valid Stellar account address.");
              return;
            }
            stop();
            setOpen(false);
            onScan(address);
            return;
          }
        } catch {
          // A single failed decode is normal while the camera focuses.
        }
      }
      if (activeRef.current) {
        timerRef.current = setTimeout(() => void scanFrame(), 250);
      }
    };
    void scanFrame();
  }, [fail, onScan, stop, tr]);

  const buttonLabel = label ?? tr("Scan QR code");

  return (
    <div className={`flex flex-col items-start gap-1 ${className}`}>
      <button
        type="button"
        className="btn-ghost whitespace-nowrap"
        aria-label={buttonLabel}
        aria-expanded={open}
        onClick={() => void start()}
      >
        {starting ? tr("Starting camera…") : tr("Scan QR code")}
      </button>
      {error && (
        <p role="alert" className="max-w-xs text-xs text-danger">
          {error}
        </p>
      )}
      {open && (
        <div
          role="region"
          aria-label={tr("QR scanner")}
          className="w-full max-w-xs space-y-2 rounded-lg border border-edge bg-surface/50 p-3"
        >
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label={tr("Camera preview for QR scanning")}
            className="h-40 w-full rounded bg-ink object-cover"
          />
          <p className="text-xs text-muted">
            {tr("Point the camera at a QR code that contains a Stellar address.")}
          </p>
          <button
            type="button"
            className="btn-ghost text-xs"
            onClick={() => {
              stop();
              setOpen(false);
              setStarting(false);
            }}
          >
            {tr("Stop scanning")}
          </button>
        </div>
      )}
    </div>
  );
}
