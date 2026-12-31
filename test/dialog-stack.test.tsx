// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "@/components/Dialog";

/**
 * The signing review opens on top of the plan-change confirmation. With both
 * trapping focus, each pulled it back from the other until the call stack
 * overflowed.
 */

afterEach(cleanup);

function Pair({ upper, onLower, onUpper }: { upper: boolean; onLower: () => void; onUpper: () => void }) {
  return (
    <>
      <Dialog open onClose={onLower} title="Lower">
        <button type="button">In lower</button>
      </Dialog>
      <Dialog open={upper} onClose={onUpper} title="Upper">
        <button type="button">In upper</button>
      </Dialog>
    </>
  );
}

describe("one dialog on top of another", () => {
  it("keeps focus in the upper dialog", () => {
    const { rerender } = render(<Pair upper={false} onLower={vi.fn()} onUpper={vi.fn()} />);
    rerender(<Pair upper onLower={vi.fn()} onUpper={vi.fn()} />);
    const upper = screen.getByRole("dialog", { name: "Upper" });

    expect(document.activeElement).toBe(upper);
    screen.getByRole("button", { name: "In lower" }).focus();
    expect(document.activeElement).toBe(upper);
  });

  it("closes only the upper dialog on Escape, then the lower one", () => {
    const onLower = vi.fn();
    const onUpper = vi.fn();
    const { rerender } = render(<Pair upper onLower={onLower} onUpper={onUpper} />);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onUpper).toHaveBeenCalledTimes(1);
    expect(onLower).not.toHaveBeenCalled();

    rerender(<Pair upper={false} onLower={onLower} onUpper={onUpper} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onLower).toHaveBeenCalledTimes(1);
  });
});
