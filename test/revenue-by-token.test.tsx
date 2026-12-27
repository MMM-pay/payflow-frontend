// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { RevenueByToken } from "@/components/RevenueByToken";
import type { TokenRevenueRow } from "@/lib/revenue-breakdown";
import type { TokenMeta } from "@/lib/format";

const XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

const metas = new Map<string, TokenMeta>([
  [XLM, { symbol: "XLM", decimals: 7 }],
  [USDC, { symbol: "USDC", decimals: 7 }],
]);

const rows: TokenRevenueRow[] = [
  {
    token: XLM,
    net: 30_000_000n,
    gross: null,
    fee: null,
    charges: null,
    share: 30,
    estimated: false,
  },
  {
    token: USDC,
    net: 70_000_000n,
    gross: 71_000_000n,
    fee: 1_000_000n,
    charges: 3,
    share: 70,
    estimated: true,
  },
];

afterEach(cleanup);

describe("RevenueByToken", () => {
  it("shows loading and unavailable states", () => {
    const { rerender } = render(
      <RevenueByToken rows={[]} metas={metas} loading />,
    );
    expect(screen.getByRole("status").textContent).toContain("Loading revenue by token");

    rerender(<RevenueByToken rows={[]} metas={metas} unavailable />);
    expect(screen.getByText(/needs the payflow indexer/i)).toBeTruthy();
  });

  it("shows an empty state for a catalogue with no revenue rows", () => {
    render(<RevenueByToken rows={[]} metas={metas} />);
    expect(screen.getByText("No revenue by token yet")).toBeTruthy();
  });

  it("renders an accessible table and a labelled chart summary", () => {
    render(<RevenueByToken rows={rows} metas={metas} />);

    const chart = screen.getByRole("img", { name: /Revenue split across 2 settlement tokens/i });
    expect(chart).toBeTruthy();

    const table = screen.getByRole("table");
    const body = within(table);
    expect(body.getAllByText("XLM").length).toBeGreaterThan(0);
    expect(body.getAllByText("USDC").length).toBeGreaterThan(0);
    expect(body.getByLabelText("3 XLM")).toBeTruthy();
    expect(body.getByLabelText("7 USDC")).toBeTruthy();
    expect(body.getByText("30%")).toBeTruthy();
    expect(body.getByText("70%")).toBeTruthy();
    // Only the estimated token carries the estimate badge.
    expect(body.getByText("Estimated")).toBeTruthy();
  });
});
