// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QrScanner } from "@/components/QrScanner";

const ADDRESS = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

interface FakeDetector {
  detect: ReturnType<typeof vi.fn>;
}

const stopTrack = vi.fn();
const getUserMedia = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  getUserMedia.mockResolvedValue({
    getTracks: () => [{ stop: stopTrack }],
  } as unknown as MediaStream);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
  Object.defineProperty(HTMLMediaElement.prototype, "readyState", {
    configurable: true,
    value: 2,
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
});

function installDetector(detect: FakeDetector["detect"]) {
  class BarcodeDetector {
    detect = detect;
  }
  (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = BarcodeDetector;
}

describe("QrScanner (#194)", () => {
  it("does not request the camera until the button is pressed", () => {
    installDetector(vi.fn(async () => []));
    render(<QrScanner onScan={vi.fn()} />);
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "QR scanner" })).toBeNull();
  });

  it("scans a valid address and hands it to the caller", async () => {
    installDetector(vi.fn(async () => [{ rawValue: ADDRESS }]));
    const onScan = vi.fn();
    render(<QrScanner onScan={onScan} />);

    fireEvent.click(screen.getByRole("button", { name: "Scan QR code" }));

    await waitFor(() => expect(onScan).toHaveBeenCalledWith(ADDRESS));
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalled();
  });

  it("rejects an invalid QR code with a message and does not scan it", async () => {
    installDetector(vi.fn(async () => [{ rawValue: "https://example.com" }]));
    const onScan = vi.fn();
    render(<QrScanner onScan={onScan} />);

    fireEvent.click(screen.getByRole("button", { name: "Scan QR code" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "That QR code is not a valid Stellar account address.",
    );
    expect(onScan).not.toHaveBeenCalled();
    expect(stopTrack).toHaveBeenCalled();
  });

  it("explains when the browser cannot scan QR codes", async () => {
    delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector;
    render(<QrScanner onScan={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Scan QR code" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "This browser cannot scan QR codes. Type the address instead.",
    );
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("explains a denied camera permission", async () => {
    installDetector(vi.fn(async () => []));
    getUserMedia.mockRejectedValue(new Error("NotAllowedError"));
    render(<QrScanner onScan={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Scan QR code" }));

    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Camera access was denied. Allow camera access or type the address instead.",
    );
  });
});
