import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import { assertSafeToWrite, planTabPush, type PlannedRow, type SheetEntry, type SheetMapping } from "@/lib/domain/sheets";
import type { SheetsClient } from "@/lib/integrations/sheets";
import { getSettings } from "./settings";

interface PendingRow {
  id: number;
  work_date: string;
  duration_sec: number;
  activity: string;
  notes: string;
  project_id: number;
  project_name: string;
  sheet_tab: string;
  sheet_layout: "standard" | "with-project";
  sheet_project_value: string | null;
}

export interface PendingEntry extends SheetEntry {
  projectId: number;
  projectName: string;
  mapping: SheetMapping;
}

/** Entries that have a mapped project and have not been sent to the sheet yet. */
export async function listPending(db: DB, range: { from?: string; to?: string } = {}): Promise<PendingEntry[]> {
  const where = ["t.is_running = 0", "t.sheet_pushed_at IS NULL", "t.duration_sec > 0", "p.sheet_tab IS NOT NULL"];
  const args: unknown[] = [];
  if (range.from) {
    where.push("t.work_date >= ?");
    args.push(range.from);
  }
  if (range.to) {
    where.push("t.work_date <= ?");
    args.push(range.to);
  }
  const rows = (await db
    .prepare(
      `SELECT t.id, t.work_date, t.duration_sec, t.activity, t.notes, p.id AS project_id, p.name AS project_name,
              p.sheet_tab, p.sheet_layout, p.sheet_project_value
       FROM time_entries t JOIN projects p ON p.id = t.project_id
       WHERE ${where.join(" AND ")} ORDER BY t.work_date, t.id`,
    )
    .all(...args)) as PendingRow[];
  return rows.map((r) => ({
    id: r.id,
    workDate: r.work_date,
    durationSec: r.duration_sec,
    activity: r.activity,
    notes: r.notes,
    projectId: r.project_id,
    projectName: r.project_name,
    mapping: { tab: r.sheet_tab, layout: r.sheet_layout, projectValue: r.sheet_project_value ?? r.project_name },
  }));
}

/** Entries that cannot be sent because their project has no sheet tab (or no project). */
export async function countUnmapped(db: DB): Promise<number> {
  const r = (await db
    .prepare(
      `SELECT COUNT(*) AS n FROM time_entries t LEFT JOIN projects p ON p.id = t.project_id
       JOIN workspaces w ON w.id = t.workspace_id
       WHERE w.kind = 'inc' AND t.is_running = 0 AND t.sheet_pushed_at IS NULL AND t.duration_sec > 0 AND (p.id IS NULL OR p.sheet_tab IS NULL)`,
    )
    .get()) as { n: number };
  return r.n;
}

export interface PushPreview {
  target: "sandbox" | "google";
  person: string;
  rows: (PlannedRow & { workDate: string; activity: string; notes: string; durationSec: number })[];
  willWrite: number;
  duplicates: number;
}

async function planFor(db: DB, client: SheetsClient, pending: PendingEntry[]): Promise<{ rows: PlannedRow[]; person: string }> {
  const person = (await getSettings(db)).personName;
  const byTab = new Map<string, PendingEntry[]>();
  for (const p of pending) {
    const list = byTab.get(p.mapping.tab) ?? [];
    list.push(p);
    byTab.set(p.mapping.tab, list);
  }
  const rows: PlannedRow[] = [];
  for (const [tab, entries] of byTab) {
    const existing = await client.readValues(tab);
    const mappingById = new Map(entries.map((e) => [e.id, e.mapping]));
    rows.push(...planTabPush({ entries, mapping: (e) => mappingById.get(e.id)!, person, existing }));
  }
  return { rows, person };
}

export async function previewPush(db: DB, client: SheetsClient, range: { from?: string; to?: string } = {}): Promise<PushPreview> {
  const pending = await listPending(db, range);
  const { rows, person } = await planFor(db, client, pending);
  const byId = new Map(pending.map((p) => [p.id, p]));
  const detailed = rows.map((r) => {
    const p = byId.get(r.entryId)!;
    return { ...r, workDate: p.workDate, activity: p.activity, notes: p.notes, durationSec: p.durationSec };
  });
  return {
    target: client.kind,
    person,
    rows: detailed,
    willWrite: rows.filter((r) => r.duplicateOfRow === null).length,
    duplicates: rows.filter((r) => r.duplicateOfRow !== null).length,
  };
}

export interface PushResult {
  written: number;
  skippedDuplicates: number;
  target: "sandbox" | "google";
}

/**
 * Send the chosen entries. The plan is recomputed against the sheet as it is right now, so a row
 * someone else added since the preview can never be overwritten. Entries that turn out to be
 * duplicates are marked as pushed (they are already there) but nothing is written for them.
 */
export async function confirmPush(db: DB, client: SheetsClient, entryIds: number[]): Promise<PushResult> {
  if (entryIds.length === 0) return { written: 0, skippedDuplicates: 0, target: client.kind };
  const wanted = new Set(entryIds);
  const pending = (await listPending(db)).filter((p) => wanted.has(p.id));
  if (pending.length === 0) return { written: 0, skippedDuplicates: 0, target: client.kind };

  const { rows } = await planFor(db, client, pending);
  const allowedTabs = new Set(pending.map((p) => p.mapping.tab));
  assertSafeToWrite(rows, allowedTabs);

  const writable = rows.filter((r) => r.duplicateOfRow === null);
  await client.writeRanges(writable.map((r) => ({ range: r.range, values: r.values })));

  const stamp = nowIso();
  await db.transaction(async () => {
    const mark = db.prepare("UPDATE time_entries SET sheet_pushed_at = ? WHERE id = ? AND sheet_pushed_at IS NULL");
    for (const r of rows) await mark.run(stamp, r.entryId);
    await db.prepare("INSERT INTO sheet_pushes (created_at, target, row_count, detail_json) VALUES (?,?,?,?)").run(
      stamp,
      client.kind,
      writable.length,
      JSON.stringify(rows.map((r) => ({ entryId: r.entryId, tab: r.tab, row: r.rowNumber, duplicate: r.duplicateOfRow !== null }))),
    );
  })();

  return { written: writable.length, skippedDuplicates: rows.length - writable.length, target: client.kind };
}

export interface PushLogItem {
  id: number;
  createdAt: string;
  target: string;
  rowCount: number;
}

export async function listPushLog(db: DB, limit = 10): Promise<PushLogItem[]> {
  const rows = (await db
    .prepare("SELECT id, created_at, target, row_count FROM sheet_pushes ORDER BY id DESC LIMIT ?")
    .all(limit)) as { id: number; created_at: string; target: string; row_count: number }[];
  return rows.map((r) => ({ id: r.id, createdAt: r.created_at, target: r.target, rowCount: r.row_count }));
}
