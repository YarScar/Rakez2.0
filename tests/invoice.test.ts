import { describe, expect, it } from "vitest";
import { buildInvoiceLines, describeLine, invoiceNumbers, invoiceTotals, nextSequence, type InvoiceEntry } from "@/lib/domain/invoice";
import { formatHMM } from "@/lib/domain/duration";

const H = 3600;
const entry = (projectLabel: string, activity: string, sec: number, rateCents = 2000, tag: string | null = null): InvoiceEntry => ({
  projectLabel,
  activity,
  tag,
  durationSec: sec,
  rateCents,
});

describe("invoice", () => {
  // Regression: the real INV-005 (November 2026) must reproduce to the cent.
  it("reproduces invoice INV-005", () => {
    const entries = [
      entry("One Off Apparel", "Development", 30 * H),
      entry("One Off Apparel", "Testing/QA", 24 * H + 1800),
      entry("One Off Apparel", "Project Management", 44 * H),
      entry("LP Teaching and PD", "Misc", 5 * H),
      entry("One Off Apparel", "Development", 27 * H), // second batch of dev hours merges into line 1
      entry("LP Teaching and PD", "Misc", 1 * H, 2600, "Figma Facilitation"),
    ];
    const lines = buildInvoiceLines(entries);
    expect(lines.map((l) => [l.description, formatHMM(l.durationSec), l.rateCents, l.totalCents])).toEqual([
      ["Development for One Off Apparel", "57:00", 2000, 114000],
      ["Testing/QA for One Off Apparel", "24:30", 2000, 49000],
      ["Project Management for One Off Apparel", "44:00", 2000, 88000],
      ["Miscellaneous for LP Teaching and PD", "5:00", 2000, 10000],
      ["Miscellaneous – Figma Facilitation for LP Teaching and PD", "1:00", 2600, 2600],
    ]);
    const totals = invoiceTotals(lines);
    expect(totals.totalCents).toBe(263600);
    expect(formatHMM(totals.totalSec)).toBe("131:30");
  });

  it("keeps different rates for the same work on separate lines", () => {
    const lines = buildInvoiceLines([entry("A", "Dev", H, 2000), entry("A", "Dev", H, 2500)]);
    expect(lines).toHaveLength(2);
  });

  it("ignores zero-length entries", () => {
    expect(buildInvoiceLines([entry("A", "Dev", 0)])).toEqual([]);
  });

  it("labels activities sensibly", () => {
    expect(describeLine({ projectLabel: "X", activity: "misc", tag: null })).toBe("Miscellaneous for X");
  });

  it("numbers invoices like the existing ones", () => {
    expect(invoiceNumbers(5, 2026)).toEqual({ invoiceNr: "INV-005", projectRef: "Project Inc-005", yearRef: "2026-005" });
    expect(invoiceNumbers(12, 2027).invoiceNr).toBe("INV-012");
  });

  it("finds the next sequence", () => {
    expect(nextSequence([])).toBe(1);
    expect(nextSequence(["INV-004", "INV-005"])).toBe(6);
  });
});
