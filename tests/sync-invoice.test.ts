import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/lib/db/client";
import { addEntry } from "@/lib/services/time";
import { confirmPush, countUnmapped, listPending, listPushLog, previewPush } from "@/lib/services/sync";
import { SandboxSheets, type SheetsClient } from "@/lib/integrations/sheets";
import { createOrRefreshInvoice, deleteDraftInvoice, getInvoice, InvoiceError, listInvoices, markInvoicePaid, markInvoiceSent } from "@/lib/services/invoices";
import { listIncome } from "@/lib/services/money";
import { project, testDb, ws } from "./helpers";
import { PushSafetyError } from "@/lib/domain/sheets";

let db: DB;
let sheets: SandboxSheets;
beforeEach(async () => {
  db = await testDb();
  sheets = new SandboxSheets(db, async () => ["One Off Apparel AI", "LP Teaching and PD"]);
});

const log = async (over: Record<string, unknown> = {}) =>
  await addEntry(db, {
    workspaceId: (await ws(db, "inc")).id,
    projectId: (await project(db, "One Off Apparel")).id,
    activity: "Development",
    workDate: "2026-11-12",
    durationSec: 5400,
    notes: "built",
    ...over,
  });

describe("sheet sync", () => {
  it("previews rows for unsent, mapped entries and writes nothing", async () => {
    await log();
    await log({ workDate: "2026-11-13", notes: "more" });
    const preview = await previewPush(db, sheets);
    expect(preview.target).toBe("sandbox");
    expect(preview.willWrite).toBe(2);
    expect(preview.rows.map((r) => r.range)).toEqual(["'One Off Apparel AI'!A2:E2", "'One Off Apparel AI'!A3:E3"]);
    expect(preview.rows[0]!.values).toEqual(["11/12/2026", "Yara", "1:30:00", "Development", "built"]);
    expect((await sheets.readValues("One Off Apparel AI")).length).toBe(1); // header only
  });

  it("writes confirmed entries, marks them sent, and logs the push", async () => {
    const a = await log();
    const result = await confirmPush(db, sheets, [a.id]);
    expect(result).toEqual({ written: 1, skippedDuplicates: 0, target: "sandbox" });
    expect((await sheets.readValues("One Off Apparel AI"))[1]).toEqual(["11/12/2026", "Yara", "1:30:00", "Development", "built"]);
    expect(await listPending(db)).toHaveLength(0);
    expect((await listPushLog(db))[0]).toMatchObject({ rowCount: 1, target: "sandbox" });
  });

  it("only sends the entries that were confirmed (day-by-day approval)", async () => {
    const a = await log();
    const b = await log({ workDate: "2026-11-13" });
    await confirmPush(db, sheets, [a.id]);
    expect((await listPending(db)).map((p) => p.id)).toEqual([b.id]);
  });

  it("never sends the same entry twice", async () => {
    const a = await log();
    await confirmPush(db, sheets, [a.id]);
    expect(await confirmPush(db, sheets, [a.id])).toMatchObject({ written: 0 });
    expect((await sheets.readValues("One Off Apparel AI")).length).toBe(2);
  });

  it("skips a row that someone already added by hand, but still marks it done", async () => {
    await sheets.writeRanges([{ range: "'One Off Apparel AI'!A2:E2", values: ["11/12/2026", "Yara", "1:30:00", "Development", "built"] }]);
    const a = await log();
    expect(await confirmPush(db, sheets, [a.id])).toMatchObject({ written: 0, skippedDuplicates: 1 });
    expect(await listPending(db)).toHaveLength(0);
    expect((await sheets.readValues("One Off Apparel AI")).length).toBe(2);
  });

  it("appends after teammates' rows instead of overwriting them", async () => {
    await sheets.writeRanges([
      { range: "'One Off Apparel AI'!A2:E2", values: ["11/10/2026", "Christian", "1:00:00", "Project Management", ""] },
      { range: "'One Off Apparel AI'!A3:E3", values: ["11/11/2026", "Jamir", "2:00:00", "Development", ""] },
    ]);
    const a = await log();
    await confirmPush(db, sheets, [a.id]);
    const rows = await sheets.readValues("One Off Apparel AI");
    expect(rows[1]![1]).toBe("Christian");
    expect(rows[2]![1]).toBe("Jamir");
    expect(rows[3]![1]).toBe("Yara");
  });

  it("refuses to overwrite a row that appeared after the preview", async () => {
    const a = await log();
    const racing: SheetsClient = {
      kind: "sandbox",
      listTabs: () => sheets.listTabs(),
      readValues: (t) => sheets.readValues(t),
      writeRanges: async (u) => {
        await sheets.writeRanges([{ range: u[0]!.range, values: ["x", "Someone", "1:00:00", "Misc", ""] }]); // teammate wins the race
        return sheets.writeRanges(u);
      },
    };
    await expect(confirmPush(db, racing, [a.id])).rejects.toThrow(/refusing to overwrite/i);
    expect(await listPending(db)).toHaveLength(1); // not marked sent
  });

  it("ignores entries without a sheet mapping and counts them", async () => {
    await addEntry(db, { workspaceId: (await ws(db, "inc")).id, activity: "Misc", workDate: "2026-11-12", durationSec: 600 });
    expect(await listPending(db)).toHaveLength(0);
    expect(await countUnmapped(db)).toBe(1);
  });

  it("will not send entries outside the allowed set", async () => {
    const a = await log();
    expect(await confirmPush(db, sheets, [])).toMatchObject({ written: 0 });
    expect(await confirmPush(db, sheets, [a.id + 999])).toMatchObject({ written: 0 });
  });

  it("writes the Project column for tabs that have one", async () => {
    const inc = await ws(db, "inc");
    await db.prepare("INSERT INTO projects (workspace_id, name, invoice_label, sheet_tab, sheet_layout, sheet_project_value, created_at) VALUES (?,?,?,?,?,?,?)").run(
      inc.id,
      "CLI",
      "CLI",
      "Inc Ops",
      "with-project",
      "LPCLI",
      "2026-01-01",
    );
    const e = await addEntry(db, { workspaceId: inc.id, projectId: (await project(db, "CLI")).id, activity: "Development", workDate: "2026-11-12", durationSec: 1800, notes: "n" });
    await confirmPush(db, sheets, [e.id]);
    expect((await sheets.readValues("Inc Ops"))[1]).toEqual(["11/12/2026", "Yara", "0:30:00", "Development", "LPCLI", "n"]);
  });

  it("surfaces safety errors from the domain layer", async () => {
    const a = await log();
    const spy = new SandboxSheets(db, async () => []);
    const huge: number[] = [];
    for (let i = 0; i < 201; i++) huge.push((await log({ notes: `n${i}`, workDate: "2026-10-01" })).id);
    await expect(confirmPush(db, spy, [a.id, ...huge])).rejects.toThrow(PushSafetyError);
  });
});

describe("invoices", () => {
  const H = 3600;
  /** Log `hours` across several days (an entry can't exceed 24h), starting at day `startDay` of November. */
  async function spread(projectId: number, activity: string, hours: number, startDay: number, extra: Record<string, unknown> = {}) {
    let remaining = hours * H;
    for (let day = startDay; remaining > 0; day += 1) {
      const sec = Math.min(remaining, 8 * H);
      await addEntry(db, { workspaceId: (await ws(db, "inc")).id, projectId, activity, workDate: `2026-11-${String(day).padStart(2, "0")}`, durationSec: sec, ...extra });
      remaining -= sec;
    }
  }

  async function novemberHours() {
    const oo = (await project(db, "One Off Apparel")).id;
    const lp = (await project(db, "LP Teaching and PD")).id;
    await spread(oo, "Development", 57, 1);
    await spread(oo, "Testing/QA", 24.5, 10);
    await spread(oo, "Project Management", 44, 14);
    await spread(lp, "Misc", 5, 20);
    await spread(lp, "Misc", 1, 24, { tag: "Figma Facilitation", rateCentsOverride: 2600 });
    // outside the month: must not appear
    await addEntry(db, { workspaceId: (await ws(db, "inc")).id, projectId: oo, activity: "Development", workDate: "2026-12-01", durationSec: 9 * H });
  }

  it("builds the November invoice exactly like INV-005", async () => {
    await novemberHours();
    const inv = await createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-11" }, new Date("2026-12-01T15:00:00Z"));
    expect(inv.number).toBe("INV-001"); // sequence continues from the invoices stored in this app
    expect(inv.subtotalCents).toBe(263600);
    expect(inv.totalSec).toBe(131.5 * H);
    expect(inv.lines).toHaveLength(5);
    expect(inv.billTo).toBe("Building21");
    expect(inv.status).toBe("draft");
  });

  it("refreshing a draft picks up new hours and keeps the same number", async () => {
    await novemberHours();
    const first = await createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-11" });
    await addEntry(db, { workspaceId: (await ws(db, "inc")).id, projectId: (await project(db, "One Off Apparel")).id, activity: "Development", workDate: "2026-11-25", durationSec: H });
    const again = await createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-11" });
    expect(again.id).toBe(first.id);
    expect(again.number).toBe(first.number);
    expect(again.subtotalCents).toBe(first.subtotalCents + 2000);
  });

  it("numbers the next invoice after the last one", async () => {
    await novemberHours();
    await createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-11" });
    await addEntry(db, { workspaceId: (await ws(db, "inc")).id, projectId: (await project(db, "One Off Apparel")).id, activity: "Development", workDate: "2026-12-02", durationSec: H });
    expect((await createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-12" })).number).toBe("INV-002");
  });

  it("never bills the same hours on two invoices", async () => {
    await novemberHours();
    await createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-11" });
    const billed = (await db.prepare("SELECT COUNT(*) AS n FROM time_entries WHERE invoice_id IS NOT NULL").get()) as { n: number };
    const total = (await db.prepare("SELECT COUNT(*) AS n FROM time_entries").get()) as { n: number };
    expect(billed.n).toBe(total.n - 1); // everything except the December entry
  });

  it("refuses to build an empty invoice", async () => {
    await expect(createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-01" })).rejects.toThrow(InvoiceError);
  });

  it("locks time entries once the invoice is sent, and refuses to regenerate", async () => {
    await novemberHours();
    const inv = await createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-11" });
    await markInvoiceSent(db, inv.id);
    await expect(createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-11" })).rejects.toThrow(/already sent/);
    const entry = (await db.prepare("SELECT id FROM time_entries WHERE invoice_id = ? LIMIT 1").get(inv.id)) as { id: number };
    const { updateEntry } = await import("@/lib/services/time");
    await expect(updateEntry(db, entry.id, { durationSec: 60 })).rejects.toThrow(/locked/);
  });

  it("records 1099 income when paid, once", async () => {
    await novemberHours();
    const inv = await createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-11" });
    await markInvoicePaid(db, inv.id, "2026-12-05");
    await markInvoicePaid(db, inv.id, "2026-12-05");
    const income = await listIncome(db, "2026-12-01", "2026-12-31");
    expect(income).toHaveLength(1);
    expect(income[0]).toMatchObject({ kind: "1099", grossCents: 263600, invoiceId: inv.id });
    expect((await getInvoice(db, inv.id))?.status).toBe("paid");
  });

  it("deleting a draft frees its hours", async () => {
    await novemberHours();
    const inv = await createOrRefreshInvoice(db, { workspaceId: (await ws(db, "inc")).id, month: "2026-11" });
    await deleteDraftInvoice(db, inv.id);
    expect(await listInvoices(db)).toHaveLength(0);
    const billed = (await db.prepare("SELECT COUNT(*) AS n FROM time_entries WHERE invoice_id IS NOT NULL").get()) as { n: number };
    expect(billed.n).toBe(0);
  });
});
