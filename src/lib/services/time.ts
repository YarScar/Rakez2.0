import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import { isIsoDate, todayIn } from "@/lib/domain/dates";
import { roundToIncrement } from "@/lib/domain/duration";
import { getSettings } from "./settings";

export interface TimeEntry {
  id: number;
  workspaceId: number;
  projectId: number | null;
  taskId: number | null;
  activity: string;
  tag: string | null;
  notes: string;
  workDate: string;
  startedAt: string | null;
  durationSec: number;
  isRunning: boolean;
  rateCentsOverride: number | null;
  sheetPushedAt: string | null;
  invoiceId: number | null;
  /** joined for display */
  workspaceName?: string;
  projectName?: string | null;
}

type Row = {
  id: number;
  workspace_id: number;
  project_id: number | null;
  task_id: number | null;
  activity: string;
  tag: string | null;
  notes: string;
  work_date: string;
  started_at: string | null;
  duration_sec: number;
  is_running: 0 | 1;
  rate_cents_override: number | null;
  sheet_pushed_at: string | null;
  invoice_id: number | null;
  workspace_name?: string;
  project_name?: string | null;
};

const toEntry = (r: Row): TimeEntry => ({
  id: r.id,
  workspaceId: r.workspace_id,
  projectId: r.project_id,
  taskId: r.task_id,
  activity: r.activity,
  tag: r.tag,
  notes: r.notes,
  workDate: r.work_date,
  startedAt: r.started_at,
  durationSec: r.duration_sec,
  isRunning: r.is_running === 1,
  rateCentsOverride: r.rate_cents_override,
  sheetPushedAt: r.sheet_pushed_at,
  invoiceId: r.invoice_id,
  workspaceName: r.workspace_name,
  projectName: r.project_name,
});

export const ACTIVITIES = [
  "Development",
  "Testing/QA",
  "Project Management",
  "Client Meeting",
  "Scoping",
  "Documentation",
  "Deployment",
  "Wireframes",
  "Data model",
  "User Stories",
  "Misc",
] as const;

export const JOBHUNT_ACTIVITIES = ["Applications", "Networking", "Interview prep", "Interview", "Resume/portfolio"] as const;

const isoDate = z.string().refine(isIsoDate, "Use a valid date");
const activity = z.string().trim().min(1, "Pick an activity").max(60);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v && v.length ? v : null));

const baseShape = {
  workspaceId: z.number().int().positive(),
  projectId: z.number().int().positive().nullable().default(null),
  taskId: z.number().int().positive().nullable().default(null),
  activity,
  tag: optionalText(60),
  notes: z.string().trim().max(1000).default(""),
  rateCentsOverride: z.number().int().min(0).max(1_000_000).nullable().default(null),
};

export const startTimerSchema = z.object(baseShape);
export const manualEntrySchema = z.object({
  ...baseShape,
  workDate: isoDate,
  durationSec: z
    .number()
    .int()
    .positive("Enter a duration")
    .max(24 * 3600, "That is more than 24 hours"),
});

async function assertProjectBelongs(db: DB, workspaceId: number, projectId: number | null): Promise<void> {
  if (projectId === null) return;
  const r = (await db.prepare("SELECT workspace_id FROM projects WHERE id = ?").get(projectId)) as { workspace_id: number } | undefined;
  if (!r) throw new Error("Project not found");
  if (r.workspace_id !== workspaceId) throw new Error("That project belongs to a different workspace");
}

export async function getEntry(db: DB, id: number): Promise<TimeEntry | null> {
  const r = (await db.prepare("SELECT * FROM time_entries WHERE id = ?").get(id)) as Row | undefined;
  return r ? toEntry(r) : null;
}

export async function getRunning(db: DB): Promise<TimeEntry | null> {
  const r = (await db.prepare("SELECT * FROM time_entries WHERE is_running = 1").get()) as Row | undefined;
  return r ? toEntry(r) : null;
}

export function elapsedSeconds(entry: TimeEntry, now: Date = new Date()): number {
  if (!entry.isRunning || !entry.startedAt) return entry.durationSec;
  return Math.max(0, Math.floor((now.getTime() - new Date(entry.startedAt).getTime()) / 1000));
}

export async function startTimer(db: DB, input: unknown, now: Date = new Date()): Promise<TimeEntry> {
  const t = startTimerSchema.parse(input);
  await assertProjectBelongs(db, t.workspaceId, t.projectId);
  const tz = (await getSettings(db)).timezone;
  return db.transaction(async () => {
    if (await getRunning(db)) await stopTimer(db, now);
    const info = await db
      .prepare(
        `INSERT INTO time_entries (workspace_id, project_id, task_id, activity, tag, notes, work_date, started_at, duration_sec, is_running, rate_cents_override, created_at)
         VALUES (?,?,?,?,?,?,?,?,0,1,?,?)`,
      )
      .run(t.workspaceId, t.projectId, t.taskId, t.activity, t.tag, t.notes, todayIn(tz, now), now.toISOString(), t.rateCentsOverride, nowIso());
    return (await getEntry(db, Number(info.lastInsertRowid)))!;
  })();
}

export async function stopTimer(db: DB, now: Date = new Date()): Promise<TimeEntry | null> {
  const running = await getRunning(db);
  if (!running) return null;
  let sec = elapsedSeconds(running, now);
  const roundMin = (await getSettings(db)).roundMinutes;
  if (roundMin > 0) sec = roundToIncrement(sec, roundMin * 60, "nearest");
  await db.prepare("UPDATE time_entries SET is_running = 0, duration_sec = ? WHERE id = ?").run(sec, running.id);
  return await getEntry(db, running.id);
}

export async function addEntry(db: DB, input: unknown): Promise<TimeEntry> {
  const e = manualEntrySchema.parse(input);
  await assertProjectBelongs(db, e.workspaceId, e.projectId);
  const info = await db
    .prepare(
      `INSERT INTO time_entries (workspace_id, project_id, task_id, activity, tag, notes, work_date, duration_sec, rate_cents_override, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(e.workspaceId, e.projectId, e.taskId, e.activity, e.tag, e.notes, e.workDate, e.durationSec, e.rateCentsOverride, nowIso());
  return (await getEntry(db, Number(info.lastInsertRowid)))!;
}

export class LockedEntryError extends Error {}

async function assertEditable(db: DB, e: TimeEntry): Promise<void> {
  if (e.isRunning) throw new LockedEntryError("Stop the timer before editing this entry.");
  if (e.sheetPushedAt) throw new LockedEntryError("This entry was already sent to the sheet, so it is locked.");
  if (e.invoiceId !== null) {
    const inv = (await db.prepare("SELECT status FROM invoices WHERE id = ?").get(e.invoiceId)) as { status: string } | undefined;
    if (inv && inv.status !== "draft") throw new LockedEntryError("This entry is on a sent invoice, so it is locked.");
  }
}

export const entryPatchSchema = manualEntrySchema.omit({ workspaceId: true }).partial();

export async function updateEntry(db: DB, id: number, patch: unknown): Promise<TimeEntry> {
  const e = await getEntry(db, id);
  if (!e) throw new Error("Entry not found");
  await assertEditable(db, e);
  const p = entryPatchSchema.parse(patch);
  if (p.projectId !== undefined) await assertProjectBelongs(db, e.workspaceId, p.projectId);
  const map: Record<string, string> = {
    projectId: "project_id",
    taskId: "task_id",
    activity: "activity",
    tag: "tag",
    notes: "notes",
    workDate: "work_date",
    durationSec: "duration_sec",
    rateCentsOverride: "rate_cents_override",
  };
  const cols: string[] = [];
  const args: unknown[] = [];
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    cols.push(`${map[k]!} = ?`);
    args.push(v);
  }
  if (cols.length) await db.prepare(`UPDATE time_entries SET ${cols.join(", ")} WHERE id = ?`).run(...args, id);
  return (await getEntry(db, id))!;
}

export async function deleteEntry(db: DB, id: number): Promise<void> {
  const e = await getEntry(db, id);
  if (!e) return;
  await assertEditable(db, e);
  await db.prepare("DELETE FROM time_entries WHERE id = ?").run(id);
}

export interface EntryFilter {
  from?: string;
  to?: string;
  workspaceId?: number;
  projectId?: number;
  limit?: number;
}

const SELECT_JOINED = `SELECT t.*, w.name AS workspace_name, p.name AS project_name
  FROM time_entries t JOIN workspaces w ON w.id = t.workspace_id LEFT JOIN projects p ON p.id = t.project_id`;

export async function listEntries(db: DB, f: EntryFilter = {}): Promise<TimeEntry[]> {
  const where: string[] = ["t.is_running = 0"];
  const args: unknown[] = [];
  if (f.from) {
    where.push("t.work_date >= ?");
    args.push(f.from);
  }
  if (f.to) {
    where.push("t.work_date <= ?");
    args.push(f.to);
  }
  if (f.workspaceId !== undefined) {
    where.push("t.workspace_id = ?");
    args.push(f.workspaceId);
  }
  if (f.projectId !== undefined) {
    where.push("t.project_id = ?");
    args.push(f.projectId);
  }
  const sql = `${SELECT_JOINED} WHERE ${where.join(" AND ")} ORDER BY t.work_date DESC, t.id DESC LIMIT ?`;
  return ((await db.prepare(sql).all(...args, f.limit ?? 500)) as Row[]).map(toEntry);
}

export interface HoursRow {
  key: number | string;
  label: string;
  seconds: number;
}

export async function secondsByWorkspace(db: DB, from: string, to: string): Promise<HoursRow[]> {
  const rows = await db
    .prepare(
      `SELECT w.id AS key, w.name AS label, COALESCE(SUM(t.duration_sec), 0) AS seconds
       FROM workspaces w LEFT JOIN time_entries t ON t.workspace_id = w.id AND t.is_running = 0 AND t.work_date BETWEEN ? AND ?
       GROUP BY w.id ORDER BY w.sort`,
    )
    .all(from, to) as { key: number; label: string; seconds: number }[];
  return rows;
}

export async function secondsByProject(db: DB, from: string, to: string, workspaceId?: number): Promise<HoursRow[]> {
  const sql = `SELECT COALESCE(p.id, 0) AS key, COALESCE(p.name, '(no project)') AS label, SUM(t.duration_sec) AS seconds
    FROM time_entries t LEFT JOIN projects p ON p.id = t.project_id
    WHERE t.is_running = 0 AND t.work_date BETWEEN ? AND ? ${workspaceId !== undefined ? "AND t.workspace_id = ?" : ""}
    GROUP BY p.id ORDER BY seconds DESC`;
  const args = workspaceId !== undefined ? [from, to, workspaceId] : [from, to];
  return (await db.prepare(sql).all(...args)) as HoursRow[];
}

export async function secondsByActivity(db: DB, from: string, to: string, workspaceId?: number): Promise<HoursRow[]> {
  const sql = `SELECT t.activity AS key, t.activity AS label, SUM(t.duration_sec) AS seconds
    FROM time_entries t WHERE t.is_running = 0 AND t.work_date BETWEEN ? AND ? ${workspaceId !== undefined ? "AND t.workspace_id = ?" : ""}
    GROUP BY t.activity ORDER BY seconds DESC`;
  const args = workspaceId !== undefined ? [from, to, workspaceId] : [from, to];
  return (await db.prepare(sql).all(...args)) as HoursRow[];
}

export async function secondsByDay(db: DB, from: string, to: string): Promise<{ day: string; seconds: number }[]> {
  return (await db
    .prepare(
      `SELECT work_date AS day, SUM(duration_sec) AS seconds FROM time_entries
       WHERE is_running = 0 AND work_date BETWEEN ? AND ? GROUP BY work_date ORDER BY work_date`,
    )
    .all(from, to)) as { day: string; seconds: number }[];
}

/** Copy/paste block for job #2's sheet: tab-separated Date, Hours, Category, Notes. */
export async function copyPasteBlock(db: DB, workspaceId: number, from: string, to: string): Promise<string> {
  const rows = (await listEntries(db, { from, to, workspaceId })).slice().reverse();
  return rows
    .map((e) => {
      const h = Math.floor(e.durationSec / 3600);
      const m = Math.floor((e.durationSec % 3600) / 60);
      const cell = (s: string) => s.replace(/[\t\r\n]+/g, " ");
      return [e.workDate, `${h}:${String(m).padStart(2, "0")}`, cell(e.activity), cell(e.notes)].join("\t");
    })
    .join("\n");
}
