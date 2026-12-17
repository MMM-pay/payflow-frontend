// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InfoTip, Tooltip } from "@/components/Tooltip";
import { TimeAgo } from "@/components/ui";

/**
 * The inline help tooltip (issue #385): it opens on hover and on keyboard
 * focus, stays open while hovered, closes on Escape, is tied to its trigger
 * for screen readers, and has nothing to show when it has nothing to say.
 */

afterEach(cleanup);

function tooltip() {
  return screen.getByRole("tooltip", { hidden: true });
}

describe("Tooltip", () => {
  it("is hidden until its trigger is hovered or focused", () => {
    render(<Tooltip content="Charged once per period">Monthly</Tooltip>);
    expect(tooltip().hidden).toBe(true);

    const trigger = screen.getByText("Monthly");
    fireEvent.focus(trigger);
    expect(tooltip().hidden).toBe(false);
    fireEvent.blur(trigger);
    expect(tooltip().hidden).toBe(true);

    fireEvent.mouseEnter(trigger.parentElement as HTMLElement);
    expect(tooltip().hidden).toBe(false);
    fireEvent.mouseLeave(trigger.parentElement as HTMLElement);
    expect(tooltip().hidden).toBe(true);
  });

  it("is reachable with Tab and described by the tooltip text", () => {
    render(<Tooltip content="Charged once per period">Monthly</Tooltip>);
    const trigger = screen.getByText("Monthly");
    expect(trigger.tabIndex).toBe(0);
    expect(trigger.getAttribute("aria-describedby")).toBe(tooltip().id);
    expect(tooltip().textContent).toBe("Charged once per period");
  });

  it("stays open while the pointer moves onto the tooltip itself", () => {
    render(<Tooltip content="Charged once per period">Monthly</Tooltip>);
    const wrapper = screen.getByText("Monthly").parentElement as HTMLElement;
    fireEvent.mouseEnter(wrapper);
    // The tooltip sits inside the wrapper, so hovering it is still hovering
    // the wrapper and fires no mouseleave.
    fireEvent.mouseEnter(tooltip());
    expect(tooltip().hidden).toBe(false);
  });

  it("closes on Escape without moving focus", () => {
    render(<Tooltip content="Charged once per period">Monthly</Tooltip>);
    const trigger = screen.getByText("Monthly");
    trigger.focus();
    fireEvent.focus(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(tooltip().hidden).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it("renders just the trigger when there is nothing to explain", () => {
    render(<Tooltip content="">Monthly</Tooltip>);
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
    expect(screen.getByText("Monthly").tabIndex).toBe(-1);
  });

  it("keeps a duplicate out of the accessibility tree when the trigger already says it", () => {
    render(<Tooltip content="19 Oct 2026, 14:05" announce={false}>in 3 days</Tooltip>);
    expect(screen.getByText("in 3 days").hasAttribute("aria-describedby")).toBe(false);
    expect(tooltip().getAttribute("aria-hidden")).toBe("true");
  });

  it("uses the theme tokens rather than fixed colours", () => {
    render(<Tooltip content="Charged once per period">Monthly</Tooltip>);
    expect(tooltip().className).toContain("bg-panel");
    expect(tooltip().className).toContain("text-fg");
    expect(tooltip().className).toContain("border-edge");
  });
});

describe("InfoTip", () => {
  it("is a labelled button described by its explanation, toggled by a press", () => {
    render(<InfoTip label="About the protocol fee">The protocol takes 1% of every charge.</InfoTip>);
    const button = screen.getByRole("button", { name: "About the protocol fee" });
    expect(button.getAttribute("aria-describedby")).toBe(tooltip().id);
    expect(button.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(button);
    expect(tooltip().hidden).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(button);
    expect(tooltip().hidden).toBe(true);
  });

  // A real press is not just a click: the browser hovers and focuses the
  // button first, and either one opens the tooltip.
  function press(button: HTMLElement) {
    fireEvent.pointerDown(button);
    fireEvent.mouseEnter(button.parentElement as HTMLElement);
    if (document.activeElement !== button) act(() => button.focus());
    fireEvent.click(button);
  }

  it("stays open after the tap that opened it, and closes on the next one", () => {
    render(<InfoTip label="About the protocol fee">The protocol takes 1% of every charge.</InfoTip>);
    const button = screen.getByRole("button", { name: "About the protocol fee" });

    press(button);
    expect(tooltip().hidden).toBe(false);
    press(button);
    expect(tooltip().hidden).toBe(true);
    press(button);
    expect(tooltip().hidden).toBe(false);
  });

  it("opens again on the first press after Escape", () => {
    render(<InfoTip label="About the protocol fee">The protocol takes 1% of every charge.</InfoTip>);
    const button = screen.getByRole("button", { name: "About the protocol fee" });
    press(button);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(tooltip().hidden).toBe(true);
    press(button);
    expect(tooltip().hidden).toBe(false);
  });

  it("closes when the reader presses elsewhere, even if the button never took focus", () => {
    // Safari on iOS does not focus a tapped button, so there is no blur.
    render(<InfoTip label="About the protocol fee">The protocol takes 1% of every charge.</InfoTip>);
    fireEvent.click(screen.getByRole("button", { name: "About the protocol fee" }));
    fireEvent.pointerDown(tooltip());
    expect(tooltip().hidden).toBe(false);
    fireEvent.pointerDown(document.body);
    expect(tooltip().hidden).toBe(true);
  });

  it.each([
    ["left", -40, "translateX(48px)"],
    ["right", window.innerWidth - 200, "translateX(-64px)"],
    ["neither", 100, ""],
  ])("moves back on screen when it would be cut off at the edge: %s", (_edge, left, transform) => {
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(left, 0, 256, 40));
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: window.innerWidth,
    });
    try {
      render(<InfoTip label="About the protocol fee">The protocol takes 1% of every charge.</InfoTip>);
      fireEvent.click(screen.getByRole("button", { name: "About the protocol fee" }));
      expect(tooltip().style.transform).toBe(transform);
    } finally {
      rect.mockRestore();
      Reflect.deleteProperty(document.documentElement, "clientWidth");
    }
  });

  it("renders nothing without an explanation", () => {
    const { container } = render(<InfoTip label="About the fee">{null}</InfoTip>);
    expect(container.innerHTML).toBe("");
  });
});

describe("TimeAgo", () => {
  it("shows relative time with the exact time on focus, and reads both out once", () => {
    const now = Date.UTC(2026, 9, 16, 12, 0) / 1000;
    render(<TimeAgo value={now + 3 * 86_400} now={now * 1000} />);
    const time = screen.getByText((_, element) => element?.tagName === "TIME");
    expect(time.textContent).toContain("in 3 days");
    expect(time.getAttribute("dateTime")).toBe(new Date((now + 3 * 86_400) * 1000).toISOString());

    const trigger = time.parentElement as HTMLElement;
    fireEvent.focus(trigger);
    expect(tooltip().hidden).toBe(false);
    expect(tooltip().textContent).toContain("2026");
    // The exact time is in the sr-only text, so the tooltip is not announced too.
    expect(tooltip().getAttribute("aria-hidden")).toBe("true");
  });

  it("shows a dash for a missing time", () => {
    render(<TimeAgo value={0} />);
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByRole("tooltip", { hidden: true })).toBeNull();
  });
});
