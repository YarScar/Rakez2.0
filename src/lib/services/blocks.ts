import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { occurrencesBetween, type Occurrence, type RecurringBlock } from "@/lib/domain/recurring";
import { addEntry } from "./time";

export interface Block extends RecurringBlock {
  workspaceId: number;
  activity: string;
  calendarEventId: string | null;
  active: boolean;
}

type Row = {
  id: number;
  title: string;
  weekdays: string;
  start_time: string;
  duration_min: number;
  workspace_id: number;
  activity: string;
  calendar_event_id: string | null;
  active: 0 | 1;
};

const toBlock = (r: Row): Block => ({
  id: r.id,
  title: r.title,
  weekdays: r.weekdays.split(",").filter(Boolean).map(Number),
  startTime: r.start_time,
  durationMin: r.duration_min,
  workspaceId: r.workspace_id,
  activity: r.activity,
  calendarEventId: r.calendar_event_id,
  active: r.active === 1,
});

export const blockSchema = z.object({
  title: z.string().trim().min(1).max(80),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one day"),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM"),
  durationMin: z.number().int().min(5).max(12 * 60),
  workspaceId: z.number().int().positive(),
  activity: z.string().trim().max(60).default(""),
});

export async function listBlocks(db: DB, opts: { activeOnly?: boolean } = {}): Promise<Block[]> {
  const sql = `SELECT * FROM recurring_blocks ${opts.activeOnly ? "WHERE active = 1" : ""} ORDER BY id`;
  return ((await db.prepare(sql).all()) as Row[]).map(toBlock);
}

export async function addBlock(db: DB, input: unknown): Promise<Block> {
  const b = blockSchema.parse(input);
  const info = await db
    .prepare("INSERT INTO recurring_blocks (title, weekdays, start_time, duration_min, workspace_id, activity) VALUES (?,?,?,?,?,?)")
    .run(b.title, [...new Set(b.weekdays)].sort().join(","), b.startTime, b.durationMin, b.workspaceId, b.activity);
  return toBlock((await db.prepare("SELECT * FROM recurring_blocks WHERE id = ?").get(Number(info.lastInsertRowid))) as Row);
}

export async function setBlockActive(db: DB, id: number, active: boolean): Promise<void> {
  await db.prepare("UPDATE recurring_blocks SET active = ? WHERE id = ?").run(active ? 1 : 0, id);
}

export async function setCalendarEventId(db: DB, id: number, eventId: string | null): Promise<void> {
  await db.prepare("UPDATE recurring_blocks SET calendar_event_id = ? WHERE id = ?").run(eventId, id);
}

export async function deleteBlock(db: DB, id: number): Promise<void> {
  await db.prepare("DELETE FROM recurring_blocks WHERE id = ?").run(id);
}

export async function upcoming(db: DB, from: string, to: string): Promise<(Occurrence & { blockId: number })[]> {
  return occurrencesBetween(await listBlocks(db, { activeOnly: true }), from, to);
}

/** One-tap "I did it": log the planned block as real time on the given date. */
export async function logBlockAsDone(db: DB, blockId: number, date: string) {
  const b = (await listBlocks(db)).find((x) => x.id === blockId);
  if (!b) throw new Error("Block not found");
  return await addEntry(db, {
    workspaceId: b.workspaceId,
    activity: b.activity || b.title,
    notes: b.title,
    workDate: date,
    durationSec: b.durationMin * 60,
  });
}
