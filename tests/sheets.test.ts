import { describe, expect, it } from "vitest";
import {
  assertSafeToWrite,
  buildRow,
  firstEmptyRow,
  planTabPush,
  PushSafetyError,
  sanitizeCell,
  type SheetEntry,
  type SheetMapping,
} from "@/lib/domain/sheets";
import { formatSheetDate, parseSheetDate } from "@/lib/domain/dates";

const std: SheetMapping = { tab: "One Off Apparel AI", layout: "standard", projectValue: null };
const withProject: SheetMapping = { tab: "Inc Ops", layout: "with-project", projectValue: "LPCLI" };
const entry = (over: Partial<SheetEntry> = {}): SheetEntry => ({
  id: 1,
  workDate: "2026-11-12",
  durationSec: 5400,
  activity: "Development",
  notes: "built the thing",
  ...over,
});

describe("dates for sheets", () => {
  it("formats and parses M/D/YYYY", () => {
    expect(formatSheetDate("2026-09-03")).toBe("9/3/2026");
    expect(parseSheetDate("9/3/2026")).toBe("2026-09-03");
    expect(parseSheetDate("2/25/26")).toBe("2026-02-25");
    expect(parseSheetDate("3/3")).toBeNull();
    expect(parseSheetDate("13/40/2026")).toBeNull();
  });
});

describe("buildRow", () => {
  it("builds the standard 5-column row", () => {
    expect(buildRow(entry(), std, "Yara")).toEqual(["11/12/2026", "Yara", "1:30:00", "Development", "built the thing"]);
  });
  it("builds the 6-column row with a Project column", () => {
    expect(buildRow(entry(), withProject, "Yara")).toEqual(["11/12/2026", "Yara", "1:30:00", "Development", "LPCLI", "built the thing"]);
  });
  it("defuses formula injection", () => {
    expect(sanitizeCell('=HYPERLINK("x")')).toBe("'=HYPERLINK(\"x\")");
    expect(sanitizeCell("+1")).toBe("'+1");
    expect(sanitizeCell("line1\nline2")).toBe("line1 line2");
    expect(buildRow(entry({ notes: "=1+1" }), std, "Yara")[4]).toBe("'=1+1");
  });
});

describe("firstEmptyRow", () => {
  it("returns row 2 for a header-only or empty sheet", () => {
    expect(firstEmptyRow([])).toBe(2);
    expect(firstEmptyRow([["Date", "Person", "Hours", "Activity"]])).toBe(2);
  });
  it("returns the row after the last data row", () => {
    expect(firstEmptyRow([["Date"], ["9/1/2026", "Y"], ["9/2/2026", "Y"]])).toBe(4);
  });
  it("ignores blank rows at the end", () => {
    expect(firstEmptyRow([["Date"], ["9/1/2026"], ["", ""], ["", ""]])).toBe(3);
  });
});

describe("planTabPush", () => {
  const existing = [
    ["Date", "Person", "Hours", "Activity", "Notes"],
    ["11/10/2026", "Christian", "1:00:00", "Project Management", ""],
    ["11/12/2026", "Yara", "1:30:00", "Development", "built the thing"],
  ];

  it("appends after the last row, never overwriting", () => {
    const rows = planTabPush({ entries: [entry({ id: 7, notes: "new work" })], mapping: std, person: "Yara", existing });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ rowNumber: 4, range: "'One Off Apparel AI'!A4:E4", duplicateOfRow: null });
  });

  it("flags rows that are already in the sheet", () => {
    const rows = planTabPush({ entries: [entry({ id: 8 })], mapping: std, person: "Yara", existing });
    expect(rows[0]!.duplicateOfRow).toBe(3);
  });

  it("allocates consecutive rows in date order", () => {
    const rows = planTabPush({
      entries: [entry({ id: 2, workDate: "2026-11-14", notes: "b" }), entry({ id: 1, workDate: "2026-11-13", notes: "a" })],
      mapping: std,
      person: "Yara",
      existing,
    });
    expect(rows.map((r) => [r.entryId, r.rowNumber])).toEqual([
      [1, 4],
      [2, 5],
    ]);
  });

  it("keeps two identical new entries in one push", () => {
    const a = entry({ id: 1, notes: "x" });
    const b = entry({ id: 2, notes: "x" });
    const rows = planTabPush({ entries: [a, b], mapping: std, person: "Yara", existing });
    expect(rows.every((r) => r.duplicateOfRow === null)).toBe(true);
    expect(rows.map((r) => r.rowNumber)).toEqual([4, 5]);
  });

  it("uses column F for tabs with a Project column", () => {
    const rows = planTabPush({ entries: [entry()], mapping: withProject, person: "Yara", existing: [["Date"]] });
    expect(rows[0]!.range).toBe("'Inc Ops'!A2:F2");
  });
});

describe("assertSafeToWrite", () => {
  const ok = () => planTabPush({ entries: [entry()], mapping: std, person: "Yara", existing: [["Date"]] });
  it("accepts a normal plan", () => {
    expect(() => assertSafeToWrite(ok(), new Set(["One Off Apparel AI"]))).not.toThrow();
  });
  it("rejects unmapped tabs", () => {
    expect(() => assertSafeToWrite(ok(), new Set(["Other"]))).toThrow(PushSafetyError);
  });
  it("rejects the header row", () => {
    const rows = ok();
    rows[0]!.rowNumber = 1;
    rows[0]!.range = "'One Off Apparel AI'!A1:E1";
    expect(() => assertSafeToWrite(rows, new Set(["One Off Apparel AI"]))).toThrow(/header/);
  });
  it("rejects ranges that spill past the table columns", () => {
    const rows = ok();
    rows[0]!.range = "'One Off Apparel AI'!A2:Z2";
    expect(() => assertSafeToWrite(rows, new Set(["One Off Apparel AI"]))).toThrow(PushSafetyError);
  });
  it("rejects huge pushes", () => {
    const entries = Array.from({ length: 201 }, (_, i) => entry({ id: i + 1, notes: `n${i}` }));
    const rows = planTabPush({ entries, mapping: std, person: "Yara", existing: [["Date"]] });
    expect(() => assertSafeToWrite(rows, new Set(["One Off Apparel AI"]))).toThrow(/limit/);
  });
  it("rejects two entries targeting one row", () => {
    const rows = planTabPush({ entries: [entry({ id: 1, notes: "a" }), entry({ id: 2, notes: "b" })], mapping: std, person: "Yara", existing: [["Date"]] });
    rows[1]!.rowNumber = rows[0]!.rowNumber;
    rows[1]!.range = rows[0]!.range;
    expect(() => assertSafeToWrite(rows, new Set(["One Off Apparel AI"]))).toThrow(/same row/);
  });
});
