import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import { isIsoDate } from "@/lib/domain/dates";

export type TaskStatus = "todo" | "doing" | "done";

export interface Task {
  id: number;
  workspaceId: number;
  projectId: number | null;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: 1 | 2 | 3;
  dueDate: string | null;
  estimateMin: number | null;
  createdAt: string;
  completedAt: string | null;
}

type Row = {
  id: number;
  workspace_id: number;
  project_id: number | null;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: 1 | 2 | 3;
  due_date: string | null;
  estimate_min: number | null;
  created_at: string;
  completed_at: string | null;
};

const toTask = (r: Row): Task => ({
  id: r.id,
  workspaceId: r.workspace_id,
  projectId: r.project_id,
  title: r.title,
  notes: r.notes,
  status: r.status,
  priority: r.priority,
  dueDate: r.due_date,
  estimateMin: r.estimate_min,
  createdAt: r.created_at,
  completedAt: r.completed_at,
});

const isoDate = z.string().refine(isIsoDate, "Use a valid date");

export const taskSchema = z.object({
  workspaceId: z.number().int().positive(),
  projectId: z.number().int().positive().nullable().default(null),
  title: z.string().trim().min(1, "Give the task a name").max(200),
  notes: z.string().trim().max(4000).default(""),
  priority: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(2),
  dueDate: isoDate.nullable().default(null),
  estimateMin: z.number().int().positive().max(24 * 60).nullable().default(null),
});

export async function createTask(db: DB, input: unknown): Promise<Task> {
  const t = taskSchema.parse(input);
  const info = await db
    .prepare(
      "INSERT INTO tasks (workspace_id, project_id, title, notes, priority, due_date, estimate_min, created_at) VALUES (?,?,?,?,?,?,?,?)",
    )
    .run(t.workspaceId, t.projectId, t.title, t.notes, t.priority, t.dueDate, t.estimateMin, nowIso());
  return (await getTask(db, Number(info.lastInsertRowid)))!;
}

export async function getTask(db: DB, id: number): Promise<Task | null> {
  const r = (await db.prepare("SELECT * FROM tasks WHERE id = ?").get(id)) as Row | undefined;
  return r ? toTask(r) : null;
}

export interface TaskFilter {
  workspaceId?: number;
  status?: TaskStatus;
  includeDone?: boolean;
  dueOnOrBefore?: string;
}

export async function listTasks(db: DB, f: TaskFilter = {}): Promise<Task[]> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.workspaceId !== undefined) {
    where.push("workspace_id = ?");
    args.push(f.workspaceId);
  }
  if (f.status) {
    where.push("status = ?");
    args.push(f.status);
  } else if (!f.includeDone) {
    where.push("status != 'done'");
  }
  if (f.dueOnOrBefore) {
    where.push("due_date IS NOT NULL AND due_date <= ?");
    args.push(f.dueOnOrBefore);
  }
  const sql = `SELECT * FROM tasks ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY (status = 'done'), due_date IS NULL, due_date, priority, id`;
  return ((await db.prepare(sql).all(...args)) as Row[]).map(toTask);
}

export async function setTaskStatus(db: DB, id: number, status: TaskStatus): Promise<Task> {
  if (!["todo", "doing", "done"].includes(status)) throw new Error("Bad status");
  const completed = status === "done" ? nowIso() : null;
  const info = await db.prepare("UPDATE tasks SET status = ?, completed_at = ? WHERE id = ?").run(status, completed, id);
  if (info.changes === 0) throw new Error("Task not found");
  return (await getTask(db, id))!;
}

export const taskPatchSchema = taskSchema.partial();

export async function updateTask(db: DB, id: number, patch: unknown): Promise<Task> {
  const p = taskPatchSchema.parse(patch);
  const current = await getTask(db, id);
  if (!current) throw new Error("Task not found");
  // A project only makes sense inside its own workspace.
  const workspaceId = p.workspaceId ?? current.workspaceId;
  const projectId = p.projectId === undefined ? (p.workspaceId !== undefined && p.workspaceId !== current.workspaceId ? null : current.projectId) : p.projectId;
  if (projectId !== null) {
    const proj = (await db.prepare("SELECT workspace_id FROM projects WHERE id = ?").get(projectId)) as { workspace_id: number } | undefined;
    if (!proj || proj.workspace_id !== workspaceId) throw new Error("That project belongs to a different workspace");
  }
  if (p.workspaceId !== undefined) p.projectId = projectId;
  const map: Record<string, string> = {
    workspaceId: "workspace_id",
    projectId: "project_id",
    title: "title",
    notes: "notes",
    priority: "priority",
    dueDate: "due_date",
    estimateMin: "estimate_min",
  };
  const cols: string[] = [];
  const args: unknown[] = [];
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    cols.push(`${map[k]!} = ?`);
    args.push(v);
  }
  if (cols.length) await db.prepare(`UPDATE tasks SET ${cols.join(", ")} WHERE id = ?`).run(...args, id);
  const t = await getTask(db, id);
  if (!t) throw new Error("Task not found");
  return t;
}

export async function deleteTask(db: DB, id: number): Promise<void> {
  await db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
}
