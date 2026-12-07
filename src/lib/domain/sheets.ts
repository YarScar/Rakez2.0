import { formatSheetDate, parseSheetDate } from "./dates";
import { formatHMS, parseDuration } from "./duration";

/**
 * Pure logic for turning time entries into rows of the shared "Launchpad Inc. Hour Logs" workbook.
 *
 * Safety rules (enforced here and covered by tests):
 *  - append only: rows are written to the first empty row after the existing table (columns A-D decide)
 *  - never beyond the table's own columns (A-E, or A-F on tabs with a Project column)
 *  - rows already in the sheet are flagged as duplicates and skipped
 *  - an entry is only ever pushed once (the service records it)
 */

export type SheetLayout = "standard" | "with-project";

export interface SheetMapping {
  /** Exact tab name in the workbook. */
  tab: string;
  layout: SheetLayout;
  /** Value for the Project column when layout is "with-project". */
  projectValue: string | null;
}

export interface SheetEntry {
  id: number;
  workDate: string;
  durationSec: number;
  activity: string;
  notes: string;
}

export interface PlannedRow {
  entryId: number;
  tab: string;
  /** 1-based sheet row the data will be written to. */
  rowNumber: number;
  /** A1 range, e.g. 'One Off Apparel AI'!A409:E409 */
  range: string;
  values: string[];
  /** Set when an identical row already exists in the sheet; such rows are not written. */
  duplicateOfRow: number | null;
}

export class PushSafetyError extends Error {}

export const MAX_ROWS_PER_PUSH = 200;

export function lastColumn(layout: SheetLayout): "E" | "F" {
  return layout === "with-project" ? "F" : "E";
}

/** Strip characters that would turn a cell into a formula when written as USER_ENTERED. */
export function sanitizeCell(text: string): string {
  const t = text.replace(/\r?\n/g, " ").trim();
  return /^[=+\-@]/.test(t) ? `'${t}` : t;
}

export function buildRow(entry: SheetEntry, mapping: SheetMapping, person: string): string[] {
  const base = [formatSheetDate(entry.workDate), sanitizeCell(person), formatHMS(entry.durationSec), sanitizeCell(entry.activity)];
  if (mapping.layout === "with-project") {
    return [...base, sanitizeCell(mapping.projectValue ?? ""), sanitizeCell(entry.notes)];
  }
  return [...base, sanitizeCell(entry.notes)];
}

export function quoteTab(tab: string): string {
  return `'${tab.replace(/'/g, "''")}'`;
}

/**
 * values: what the Sheets API returned for columns A:D (header included). Returns the 1-based
 * row number of the first empty row after the last row that has any data in those columns.
 */
export function firstEmptyRow(values: string[][]): number {
  let last = 0;
  values.forEach((row, i) => {
    if (row.some((c) => c !== undefined && String(c).trim() !== "")) last = i + 1;
  });
  return Math.max(last, 1) + 1;
}

function rowKey(date: string, person: string, durationSec: number, activity: string, notes: string): string {
  return [date, person.trim().toLowerCase(), durationSec, activity.trim().toLowerCase(), notes.trim().toLowerCase()].join("|");
}

/** Index existing sheet rows so duplicates can be detected. Returns key -> 1-based row number. */
export function indexExistingRows(values: string[][], layout: SheetLayout): Map<string, number> {
  const index = new Map<string, number>();
  values.forEach((row, i) => {
    if (i === 0) return; // header
    const date = parseSheetDate(String(row[0] ?? ""));
    const sec = parseDuration(String(row[2] ?? ""));
    if (!date || sec === null) return;
    const notes = layout === "with-project" ? String(row[5] ?? "") : String(row[4] ?? "");
    const key = rowKey(date, String(row[1] ?? ""), sec, String(row[3] ?? ""), notes);
    if (!index.has(key)) index.set(key, i + 1);
  });
  return index;
}

export interface PlanInput {
  entries: SheetEntry[];
  /** One mapping for the tab, or a function when several projects share a tab (they must share a layout). */
  mapping: SheetMapping | ((entry: SheetEntry) => SheetMapping);
  person: string;
  /** Values of the tab as read from the sheet (columns A:F, header included). */
  existing: string[][];
}

export function planTabPush({ entries, mapping, person, existing }: PlanInput): PlannedRow[] {
  const mapFor = typeof mapping === "function" ? mapping : () => mapping;
  const sorted = [...entries].sort((a, b) => a.workDate.localeCompare(b.workDate) || a.id - b.id);
  if (sorted.length === 0) return [];
  const first = mapFor(sorted[0]!);
  const known = indexExistingRows(existing, first.layout);
  let next = firstEmptyRow(existing.map((r) => r.slice(0, 4)));
  const end = lastColumn(first.layout);
  const planned: PlannedRow[] = [];

  for (const entry of sorted) {
    const m = mapFor(entry);
    if (m.tab !== first.tab || m.layout !== first.layout) throw new PushSafetyError("Entries for one tab must share the same tab and layout.");
    const values = buildRow(entry, m, person);
    const key = rowKey(entry.workDate, person, entry.durationSec, entry.activity, entry.notes);
    const dup = known.get(key) ?? null;
    if (dup !== null) {
      planned.push({ entryId: entry.id, tab: first.tab, rowNumber: dup, range: "", values, duplicateOfRow: dup });
      continue;
    }
    planned.push({
      entryId: entry.id,
      tab: first.tab,
      rowNumber: next,
      range: `${quoteTab(first.tab)}!A${next}:${end}${next}`,
      values,
      duplicateOfRow: null,
    });
    // Two identical entries in one push are legitimate (two 30-minute sessions), so no key re-add.
    next += 1;
  }
  return planned;
}

/** Final gate before any write. Throws instead of writing anything questionable. */
export function assertSafeToWrite(rows: PlannedRow[], allowedTabs: Set<string>): void {
  const writable = rows.filter((r) => r.duplicateOfRow === null);
  if (writable.length > MAX_ROWS_PER_PUSH) {
    throw new PushSafetyError(`Refusing to write ${writable.length} rows at once (limit ${MAX_ROWS_PER_PUSH}).`);
  }
  const seen = new Set<string>();
  for (const r of writable) {
    if (!allowedTabs.has(r.tab)) throw new PushSafetyError(`Tab "${r.tab}" is not mapped for this app.`);
    if (r.rowNumber < 2) throw new PushSafetyError("Refusing to overwrite the header row.");
    const m = /!A(\d+):([EF])(\d+)$/.exec(r.range);
    if (!m || m[1] !== m[3] || Number(m[1]) !== r.rowNumber) throw new PushSafetyError(`Unexpected range ${r.range}.`);
    const slot = `${r.tab}#${r.rowNumber}`;
    if (seen.has(slot)) throw new PushSafetyError(`Two entries would write to the same row (${slot}).`);
    seen.add(slot);
  }
}
