// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WalletLayoutInner } from "@/components/WalletLayoutInner";

const mockWallet = vi.hoisted(() => ({
  address: null as string | null,
  connecting: false,
  error: null as string | null,
  networkMismatch: false,
  walletNetwork: null as string | null,
  connect: vi.fn(),
  disconnect: vi.fn(),
  signXdr: vi.fn(),
}));

vi.mock("@/lib/wallet", () => ({
  useWallet: () => mockWallet,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
}));

const mockNetwork = vi.hoisted(() => {
  const contracts = {
    planRegistry: "CDQ5EJTVXXX2CBMHWP3BGGUDHSK6D4I25IF5XXH3QGL2TNTBMJUOFKDB",
    vault: "CBNQEWSYYQOKNX5KB62OFT6ID5TCVSWN4PS4AXAJK6IWUEXOLVN6DXII",
    subscription: "CD5YZUJU6WLFIHGAV4J2BV42GCVZE5ZGDUGSW5CBRIA47TQHSZZW3XMM",
  };
  return {
    contracts,
    network: {
      id: "testnet",
      label: "Testnet",
      networkPassphrase: "Test SDF Network ; September 2015",
      contracts,
      explorerBase: "https://stellar.expert/explorer/testnet",
      disclaimer: "Stellar testnet · unaudited · do not use with real funds",
    },
  };
});

vi.mock("@/lib/config", () => ({
  config: {
    networkPassphrase: mockNetwork.network.networkPassphrase,
    contracts: mockNetwork.contracts,
  },
  explorerBase: mockNetwork.network.explorerBase,
  defaultNetwork: () => mockNetwork.network,
  activeNetwork: () => mockNetwork.network,
  availableNetworks: () => [],
  selectNetwork: vi.fn(),
}));

afterEach(cleanup);

function renderLayout() {
  render(
    <WalletLayoutInner>
      <div>Content</div>
    </WalletLayoutInner>,
  );
  return document.getElementById("global-search") as HTMLInputElement;
}

/**
 * #515 asks for the command-palette shortcut. The header search *is* the
 * palette, so the shortcut focuses it rather than opening a second surface.
 */
describe("global search keyboard shortcut (#515)", () => {
  it("focuses the search field on Ctrl+K from anywhere on the page", () => {
    const input = renderLayout();
    expect(document.activeElement).not.toBe(input);

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(document.activeElement).toBe(input);
  });

  it("focuses it on Cmd+K too, for macOS", () => {
    const input = renderLayout();
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    expect(document.activeElement).toBe(input);
  });

  it("accepts an uppercase K, as Shift or caps lock sends it", () => {
    const input = renderLayout();
    fireEvent.keyDown(document, { key: "K", metaKey: true });
    expect(document.activeElement).toBe(input);
  });

  it("still reaches search while the reader is typing in another field", () => {
    const input = renderLayout();
    const other = document.createElement("input");
    document.body.appendChild(other);
    other.focus();
    expect(document.activeElement).toBe(other);

    fireEvent.keyDown(other, { key: "k", ctrlKey: true });
    expect(document.activeElement).toBe(input);
    other.remove();
  });

  it("selects existing text so the next keystroke replaces the query", () => {
    const input = renderLayout();
    fireEvent.change(input, { target: { value: "coffee" } });

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe("coffee".length);
  });

  it("leaves a plain k alone, so typing a k is never stolen", () => {
    const input = renderLayout();
    fireEvent.keyDown(document, { key: "k" });
    expect(document.activeElement).not.toBe(input);
  });

  it("leaves Ctrl+Alt+K alone, so it cannot shadow an OS or browser binding", () => {
    const input = renderLayout();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true, altKey: true });
    expect(document.activeElement).not.toBe(input);
  });

  it("keeps the existing / shortcut working", () => {
    const input = renderLayout();
    fireEvent.keyDown(document, { key: "/" });
    expect(document.activeElement).toBe(input);
  });

  it("does not steal / while the reader is typing in another field", () => {
    const input = renderLayout();
    const other = document.createElement("input");
    document.body.appendChild(other);
    other.focus();

    fireEvent.keyDown(other, { key: "/" });
    expect(document.activeElement).toBe(other);
    expect(document.activeElement).not.toBe(input);
    other.remove();
  });
});
