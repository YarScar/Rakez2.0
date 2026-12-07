import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import type { Cents } from "@/lib/domain/money";

export interface Workspace {
  id: number;
  slug: string;
  name: string;
  emoji: string;
  color: string;
  kind: "inc" | "job2" | "contracting" | "jobhunt" | "personal";
  incomeType: "1099" | "w2" | "none";
  defaultRateCents: Cents;
}

export interface Project {
  id: number;
  workspaceId: number;
  name: string;
  invoiceLabel: string;
  billingType: "hourly" | "fixed";
  rateCents: Cents | null;
  fixedPriceCents: Cents | null;
  status: "active" | "paused" | "done";
  sheetTab: string | null;
  sheetLayout: "standard" | "with-project";
  sheetProjectValue: string | null;
}

type WsRow = {
  id: number;
  slug: string;
  name: string;
  emoji: string;
  color: string;
  kind: Workspace["kind"];
  income_type: Workspace["incomeType"];
  default_rate_cents: number;
};

type ProjRow = {
  id: number;
  workspace_id: number;
  name: string;
  invoice_label: string;
  billing_type: Project["billingType"];
  rate_cents: number | null;
  fixed_price_cents: number | null;
  status: Project["status"];
  sheet_tab: string | null;
  sheet_layout: Project["sheetLayout"];
  sheet_project_value: string | null;
};

const toWs = (r: WsRow): Workspace => ({
  id: r.id,
  slug: r.slug,
  name: r.name,
  emoji: r.emoji,
  color: r.color,
  kind: r.kind,
  incomeType: r.income_type,
  defaultRateCents: r.default_rate_cents,
});

const toProject = (r: ProjRow): Project => ({
  id: r.id,
  workspaceId: r.workspace_id,
  name: r.name,
  invoiceLabel: r.invoice_label,
  billingType: r.billing_type,
  rateCents: r.rate_cents,
  fixedPriceCents: r.fixed_price_cents,
  status: r.status,
  sheetTab: r.sheet_tab,
  sheetLayout: r.sheet_layout,
  sheetProjectValue: r.sheet_project_value,
});

export async function listWorkspaces(db: DB): Promise<Workspace[]> {
  return ((await db.prepare("SELECT * FROM workspaces ORDER BY sort, id").all()) as WsRow[]).map(toWs);
}

export async function getWorkspace(db: DB, id: number): Promise<Workspace | null> {
  const r = (await db.prepare("SELECT * FROM workspaces WHERE id = ?").get(id)) as WsRow | undefined;
  return r ? toWs(r) : null;
}

export async function getWorkspaceBySlug(db: DB, slug: string): Promise<Workspace | null> {
  const r = (await db.prepare("SELECT * FROM workspaces WHERE slug = ?").get(slug)) as WsRow | undefined;
  return r ? toWs(r) : null;
}

export const workspacePatchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  defaultRateCents: z.number().int().min(0).max(1_000_000).optional(),
});

export async function updateWorkspace(db: DB, id: number, patch: unknown): Promise<Workspace> {
  const p = workspacePatchSchema.parse(patch);
  if (p.name !== undefined) await db.prepare("UPDATE workspaces SET name = ? WHERE id = ?").run(p.name, id);
  if (p.defaultRateCents !== undefined) await db.prepare("UPDATE workspaces SET default_rate_cents = ? WHERE id = ?").run(p.defaultRateCents, id);
  const ws = await getWorkspace(db, id);
  if (!ws) throw new Error("Workspace not found");
  return ws;
}

export async function listProjects(db: DB, opts: { workspaceId?: number; includeDone?: boolean } = {}): Promise<Project[]> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.workspaceId !== undefined) {
    where.push("workspace_id = ?");
    args.push(opts.workspaceId);
  }
  if (!opts.includeDone) where.push("status != 'done'");
  const sql = `SELECT * FROM projects ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY name`;
  return ((await db.prepare(sql).all(...args)) as ProjRow[]).map(toProject);
}

export async function getProject(db: DB, id: number): Promise<Project | null> {
  const r = (await db.prepare("SELECT * FROM projects WHERE id = ?").get(id)) as ProjRow | undefined;
  return r ? toProject(r) : null;
}

export const projectSchema = z.object({
  workspaceId: z.number().int().positive(),
  name: z.string().trim().min(1).max(80),
  invoiceLabel: z.string().trim().max(80).optional(),
  billingType: z.enum(["hourly", "fixed"]).default("hourly"),
  rateCents: z.number().int().min(0).max(1_000_000).nullable().default(null),
  fixedPriceCents: z.number().int().min(0).max(1_000_000_000).nullable().default(null),
  sheetTab: z.string().trim().max(120).nullable().default(null),
  sheetLayout: z.enum(["standard", "with-project"]).default("standard"),
  sheetProjectValue: z.string().trim().max(80).nullable().default(null),
});

export async function createProject(db: DB, input: unknown): Promise<Project> {
  const p = projectSchema.parse(input);
  const info = await db
    .prepare(
      `INSERT INTO projects (workspace_id, name, invoice_label, billing_type, rate_cents, fixed_price_cents, sheet_tab, sheet_layout, sheet_project_value, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      p.workspaceId,
      p.name,
      p.invoiceLabel?.length ? p.invoiceLabel : p.name,
      p.billingType,
      p.rateCents,
      p.fixedPriceCents,
      p.sheetTab && p.sheetTab.length ? p.sheetTab : null,
      p.sheetLayout,
      p.sheetProjectValue && p.sheetProjectValue.length ? p.sheetProjectValue : null,
      nowIso(),
    );
  return (await getProject(db, Number(info.lastInsertRowid)))!;
}

export const projectPatchSchema = projectSchema.omit({ workspaceId: true }).partial().extend({ status: z.enum(["active", "paused", "done"]).optional() });

export async function updateProject(db: DB, id: number, patch: unknown): Promise<Project> {
  const p = projectPatchSchema.parse(patch);
  const cols: string[] = [];
  const args: unknown[] = [];
  const set = (col: string, v: unknown) => {
    cols.push(`${col} = ?`);
    args.push(v);
  };
  if (p.name !== undefined) set("name", p.name);
  if (p.invoiceLabel !== undefined) set("invoice_label", p.invoiceLabel);
  if (p.billingType !== undefined) set("billing_type", p.billingType);
  if (p.rateCents !== undefined) set("rate_cents", p.rateCents);
  if (p.fixedPriceCents !== undefined) set("fixed_price_cents", p.fixedPriceCents);
  if (p.status !== undefined) set("status", p.status);
  if (p.sheetTab !== undefined) set("sheet_tab", p.sheetTab && p.sheetTab.length ? p.sheetTab : null);
  if (p.sheetLayout !== undefined) set("sheet_layout", p.sheetLayout);
  if (p.sheetProjectValue !== undefined) set("sheet_project_value", p.sheetProjectValue && p.sheetProjectValue.length ? p.sheetProjectValue : null);
  if (cols.length) await db.prepare(`UPDATE projects SET ${cols.join(", ")} WHERE id = ?`).run(...args, id);
  const out = await getProject(db, id);
  if (!out) throw new Error("Project not found");
  return out;
}

/** Hourly rate that applies to a project (project override, else workspace default). */
export function effectiveRate(project: Pick<Project, "rateCents"> | null, workspace: Pick<Workspace, "defaultRateCents">): Cents {
  return project?.rateCents ?? workspace.defaultRateCents;
}
