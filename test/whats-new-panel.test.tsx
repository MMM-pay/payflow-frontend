// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WhatsNewPanel } from "@/components/WhatsNewPanel";
import { WHATS_NEW_ENTRIES, WHATS_NEW_STORAGE_KEY } from "@/lib/whats-new";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("WhatsNewPanel", () => {
  it("starts closed on the first visit but marks unseen changes with a dot", () => {
    render(<WhatsNewPanel />);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("whats-new-dot")).toBeTruthy();
    expect(screen.getByRole("button", { name: "What's new" }).getAttribute("aria-expanded")).toBe(
      "false",
    );
  });

  it("opens the recent changes, marks them seen and remembers the version", () => {
    render(<WhatsNewPanel />);

    fireEvent.click(screen.getByRole("button", { name: "What's new" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain(WHATS_NEW_ENTRIES[0]!.title);
    expect(dialog.textContent).toContain(WHATS_NEW_ENTRIES[0]!.changes[0]!);
    expect(screen.queryByTestId("whats-new-dot")).toBeNull();
    expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(WHATS_NEW_ENTRIES[0]!.version);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByTestId("whats-new-dot")).toBeNull();
  });

  it("does not show a dot when the current version was already opened", () => {
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, WHATS_NEW_ENTRIES[0]!.version);
    render(<WhatsNewPanel />);

    expect(screen.queryByTestId("whats-new-dot")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "What's new" })).toBeTruthy();
  });

  it("still opens when storage is blocked", () => {
    const getItem = window.localStorage.getItem.bind(window.localStorage);
    const setItem = window.localStorage.setItem.bind(window.localStorage);
    window.localStorage.getItem = () => {
      throw new Error("blocked");
    };
    window.localStorage.setItem = () => {
      throw new Error("blocked");
    };
    try {
      render(<WhatsNewPanel />);
      fireEvent.click(screen.getByRole("button", { name: "What's new" }));
      expect(screen.getByRole("dialog")).toBeTruthy();
    } finally {
      window.localStorage.getItem = getItem;
      window.localStorage.setItem = setItem;
    }
  });

  it("renders nothing when there are no release notes", () => {
    const { container } = render(<WhatsNewPanel entries={[]} />);
    expect(container.textContent).toBe("");
    expect(screen.queryByRole("button", { name: "What's new" })).toBeNull();
  });

  it("shows an empty-details note for an entry with no changes", () => {
    render(
      <WhatsNewPanel
        entries={[{ version: "9.9.9", date: "", title: "Quiet release", changes: [] }]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "What's new" }));
    expect(screen.getByText("No details for this release.")).toBeTruthy();
  });
});
