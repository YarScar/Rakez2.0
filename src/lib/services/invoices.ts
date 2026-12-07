import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import { monthBounds } from "@/lib/domain/dates";
import {
  buildInvoiceLines,
  invoiceNumbers,
  invoiceTotals,
  nextSequence,
  type InvoiceEntry,
  type InvoiceLine,
} from "@/lib/domain/invoice";
import { getSettings, today } from "./settings";
import { getWorkspace } from "./workspaces";

export interface Invoice {
  id: number;
  workspaceId: number;
  number: string;
  projectRef: string;
  yearRef: string;
  month: string;
  issuedOn: string;
  billTo: string;
  status: "draft" | "sent" | "paid";
  lines: InvoiceLine[];
  subtotalCents: number;
  totalSec: number;
  paidOn: string | null;
}

type Row = {
  id: number;
  workspace_id: number;
  number: string;
  project_ref: string;
  year_ref: string;
  month: string;
  issued_on: string;
  bill_to: string;
  status: Invoice["status"];
  lines_json: string;
  subtotal_cents: number;
  total_sec: number;
  paid_on: string | null;
};

const toInvoice = (r: Row): Invoice => ({
  id: r.id,
  workspaceId: r.workspace_id,
  number: r.number,
  projectRef: r.project_ref,
  yearRef: r.year_ref,
  month: r.month,
  issuedOn: r.issued_on,
  billTo: r.bill_to,
  status: r.status,
  lines: JSON.parse(r.lines_json) as InvoiceLine[],
  subtotalCents: r.subtotal_cents,
  totalSec: r.total_sec,
  paidOn: r.paid_on,
});

export async function getInvoice(db: DB, id: number): Promise<Invoice | null> {
  const r = (await db.prepare("SELECT * FROM invoices WHERE id = ?").get(id)) as Row | undefined;
  return r ? toInvoice(r) : null;
}

export async function listInvoices(db: DB): Promise<Invoice[]> {
  return ((await db.prepare("SELECT * FROM invoices ORDER BY month DESC, id DESC").all()) as Row[]).map(toInvoice);
}

interface EntryRow {
  id: number;
  work_date: string;
  duration_sec: number;
  activity: string;
  tag: string | null;
  rate_cents_override: number | null;
  invoice_label: string | null;
  project_rate: number | null;
  default_rate: number;
}

/** Entries that belong on this month's invoice: unbilled (or already on this draft), not running. */
async function collectEntries(db: DB, workspaceId: number, month: string, invoiceId: number | null): Promise<{ ids: number[]; entries: InvoiceEntry[] }> {
  const { start, end } = monthBounds(month);
  const rows = (await db
    .prepare(
      `SELECT t.id, t.work_date, t.duration_sec, t.activity, t.tag, t.rate_cents_override,
              p.invoice_label, p.rate_cents AS project_rate, w.default_rate_cents AS default_rate
       FROM time_entries t
       JOIN workspaces w ON w.id = t.workspace_id
       LEFT JOIN projects p ON p.id = t.project_id
       WHERE t.workspace_id = ? AND t.is_running = 0 AND t.duration_sec > 0 AND t.work_date BETWEEN ? AND ?
         AND (t.invoice_id IS NULL OR t.invoice_id = ?)
       ORDER BY t.work_date, t.id`,
    )
    .all(workspaceId, start, end, invoiceId ?? -1)) as EntryRow[];
  return {
    ids: rows.map((r) => r.id),
    entries: rows.map((r) => ({
      projectLabel: r.invoice_label ?? "General",
      activity: r.activity,
      tag: r.tag,
      durationSec: r.duration_sec,
      rateCents: r.rate_cents_override ?? r.project_rate ?? r.default_rate,
    })),
  };
}

export const createInvoiceSchema = z.object({
  workspaceId: z.number().int().positive(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Pick a month"),
  billTo: z.string().trim().max(500).optional(),
});

export class InvoiceError extends Error {}

/** Create the draft invoice for a month, or refresh it if one is still a draft. */
export async function createOrRefreshInvoice(db: DB, input: unknown, now: Date = new Date()): Promise<Invoice> {
  const p = createInvoiceSchema.parse(input);
  const ws = await getWorkspace(db, p.workspaceId);
  if (!ws) throw new InvoiceError("Workspace not found");
  const settings = await getSettings(db);

  return db.transaction(async () => {
    const existing = (await db.prepare("SELECT * FROM invoices WHERE workspace_id = ? AND month = ?").get(p.workspaceId, p.month)) as Row | undefined;
    if (existing && existing.status !== "draft") {
      throw new InvoiceError(`${existing.number} for this month is already ${existing.status}; it can no longer be regenerated.`);
    }

    if (existing) await db.prepare("UPDATE time_entries SET invoice_id = NULL WHERE invoice_id = ?").run(existing.id);
    const { ids, entries } = await collectEntries(db, p.workspaceId, p.month, null);
    const lines = buildInvoiceLines(entries);
    if (lines.length === 0) throw new InvoiceError("No billable hours were logged for that month.");
    const totals = invoiceTotals(lines);
    const billTo = p.billTo ?? existing?.bill_to ?? settings.billTo;

    let invoiceId: number;
    if (existing) {
      await db.prepare("UPDATE invoices SET lines_json = ?, subtotal_cents = ?, total_sec = ?, bill_to = ? WHERE id = ?").run(
        JSON.stringify(lines),
        totals.subtotalCents,
        totals.totalSec,
        billTo,
        existing.id,
      );
      invoiceId = existing.id;
    } else {
      const seq = nextSequence(((await db.prepare("SELECT number FROM invoices").all()) as { number: string }[]).map((r) => r.number));
      const nums = invoiceNumbers(seq, Number(p.month.slice(0, 4)));
      const issued = await today(db, now);
      const info = await db
        .prepare(
          `INSERT INTO invoices (workspace_id, number, project_ref, year_ref, month, issued_on, bill_to, lines_json, subtotal_cents, total_sec, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .run(p.workspaceId, nums.invoiceNr, nums.projectRef, nums.yearRef, p.month, issued, billTo, JSON.stringify(lines), totals.subtotalCents, totals.totalSec, nowIso());
      invoiceId = Number(info.lastInsertRowid);
    }
    const link = db.prepare("UPDATE time_entries SET invoice_id = ? WHERE id = ?");
    for (const id of ids) await link.run(invoiceId, id);
    return (await getInvoice(db, invoiceId))!;
  })();
}

export async function markInvoiceSent(db: DB, id: number): Promise<Invoice> {
  const inv = await getInvoice(db, id);
  if (!inv) throw new InvoiceError("Invoice not found");
  if (inv.status === "paid") throw new InvoiceError("Already paid");
  await db.prepare("UPDATE invoices SET status = 'sent' WHERE id = ?").run(id);
  return (await getInvoice(db, id))!;
}

/** Marking paid records the income (1099) so taxes and totals stay in step. Idempotent. */
export async function markInvoicePaid(db: DB, id: number, paidOn: string): Promise<Invoice> {
  const inv = await getInvoice(db, id);
  if (!inv) throw new InvoiceError("Invoice not found");
  if (inv.status === "paid") return inv;
  await db.transaction(async () => {
    await db.prepare("UPDATE invoices SET status = 'paid', paid_on = ? WHERE id = ?").run(paidOn, id);
    await db.prepare(
      "INSERT INTO incomes (workspace_id, received_on, kind, gross_cents, withheld_cents, note, invoice_id, created_at) VALUES (?,?,?,?,?,?,?,?)",
    ).run(inv.workspaceId, paidOn, "1099", inv.subtotalCents, 0, `Invoice ${inv.number}`, id, nowIso());
  })();
  return (await getInvoice(db, id))!;
}

export async function deleteDraftInvoice(db: DB, id: number): Promise<void> {
  const inv = await getInvoice(db, id);
  if (!inv) return;
  if (inv.status !== "draft") throw new InvoiceError("Only drafts can be deleted.");
  await db.transaction(async () => {
    await db.prepare("UPDATE time_entries SET invoice_id = NULL WHERE invoice_id = ?").run(id);
    await db.prepare("DELETE FROM invoices WHERE id = ?").run(id);
  })();
}
