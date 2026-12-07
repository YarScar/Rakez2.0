import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/lib/db/client";
import { addEntry, copyPasteBlock, deleteEntry, elapsedSeconds, getRunning, listEntries, LockedEntryError, secondsByWorkspace, startTimer, stopTimer, updateEntry } from "@/lib/services/time";
import { createTask, deleteTask, listTasks, setTaskStatus, updateTask } from "@/lib/services/tasks";
import { getSettings, today, updateSettings } from "@/lib/services/settings";
import { createProject, effectiveRate, listProjects, updateProject, updateWorkspace } from "@/lib/services/workspaces";
import { project, testDb, ws } from "./helpers";

let db: DB;
beforeEach(() => {
  db = testDb();
});

describe("seed", () => {
  it("creates the five workspaces with the owner's rates", () => {
    expect(ws(db, "inc").defaultRateCents).toBe(2000);
    expect(ws(db, "job2").defaultRateCents).toBe(2200);
    expect(ws(db, "contracting").defaultRateCents).toBe(2500);
    expect(ws(db, "job2").incomeType).toBe("w2");
    expect(getSettings(db).personName).toBe("Yara");
  });
  it("is idempotent", () => {
    const again = testDb();
    expect(again).toBeTruthy();
  });
});

describe("timer", () => {
  const t0 = new Date("2026-12-03T15:00:00Z"); // 10:00 in New York

  it("starts, ticks and stops with the right duration and work date", () => {
    const e = startTimer(db, { workspaceId: ws(db, "inc").id, projectId: project(db, "One Off Apparel").id, activity: "Development" }, t0);
    expect(e.isRunning).toBe(true);
    expect(e.workDate).toBe("2026-12-03");
    expect(elapsedSeconds(e, new Date(t0.getTime() + 90_000))).toBe(90);
    const done = stopTimer(db, new Date(t0.getTime() + 5_400_000))!;
    expect(done.isRunning).toBe(false);
    expect(done.durationSec).toBe(5400);
    expect(getRunning(db)).toBeNull();
  });

  it("uses the owner's time zone for the work date (late evening stays on the same day)", () => {
    const late = new Date("2026-12-04T03:30:00Z"); // 10:30 PM Dec 3 in New York
    expect(startTimer(db, { workspaceId: ws(db, "inc").id, activity: "Misc" }, late).workDate).toBe("2026-12-03");
  });

  it("switching timers stops the previous one automatically", () => {
    const a = startTimer(db, { workspaceId: ws(db, "inc").id, activity: "Misc" }, t0);
    const b = startTimer(db, { workspaceId: ws(db, "contracting").id, activity: "Scoping" }, new Date(t0.getTime() + 600_000));
    expect(getRunning(db)?.id).toBe(b.id);
    expect(listEntries(db).find((e) => e.id === a.id)?.durationSec).toBe(600);
  });

  it("stopping with nothing running is a no-op", () => {
    expect(stopTimer(db)).toBeNull();
  });

  it("rounds to the configured increment on stop", () => {
    updateSettings(db, { roundMinutes: 15 });
    startTimer(db, { workspaceId: ws(db, "inc").id, activity: "Misc" }, t0);
    expect(stopTimer(db, new Date(t0.getTime() + 38 * 60_000))!.durationSec).toBe(45 * 60);
  });

  it("rejects a project from another workspace", () => {
    expect(() => startTimer(db, { workspaceId: ws(db, "contracting").id, projectId: project(db, "One Off Apparel").id, activity: "Misc" })).toThrow(/different workspace/);
  });
});

describe("manual entries", () => {
  const base = () => ({ workspaceId: ws(db, "inc").id, projectId: project(db, "One Off Apparel").id, activity: "Development", workDate: "2026-11-12", durationSec: 5400 });

  it("adds, lists and totals", () => {
    addEntry(db, base());
    addEntry(db, { ...base(), workspaceId: ws(db, "job2").id, projectId: null, durationSec: 3600 });
    expect(listEntries(db, { from: "2026-11-01", to: "2026-11-30" })).toHaveLength(2);
    const totals = secondsByWorkspace(db, "2026-11-01", "2026-11-30");
    expect(totals.find((t) => t.label === "Launchpad Inc.")?.seconds).toBe(5400);
    expect(totals.find((t) => t.label === "Part-time job #2")?.seconds).toBe(3600);
  });

  it.each([
    [{ durationSec: 0 }, /duration/i],
    [{ durationSec: 25 * 3600 }, /24 hours/],
    [{ workDate: "2026-02-30" }, /valid date/],
    [{ activity: "  " }, /activity/i],
  ])("validates %j", (bad, message) => {
    expect(() => addEntry(db, { ...base(), ...bad })).toThrow(message);
  });

  it("updates and deletes unlocked entries", () => {
    const e = addEntry(db, base());
    expect(updateEntry(db, e.id, { durationSec: 3600, notes: "fixed" }).durationSec).toBe(3600);
    deleteEntry(db, e.id);
    expect(listEntries(db)).toHaveLength(0);
  });

  it("locks entries that were sent to the sheet", () => {
    const e = addEntry(db, base());
    db.prepare("UPDATE time_entries SET sheet_pushed_at = '2026-12-01T00:00:00Z' WHERE id = ?").run(e.id);
    expect(() => updateEntry(db, e.id, { durationSec: 60 })).toThrow(LockedEntryError);
    expect(() => deleteEntry(db, e.id)).toThrow(LockedEntryError);
  });

  it("builds a tab-separated copy/paste block for job #2", () => {
    const w = ws(db, "job2").id;
    addEntry(db, { workspaceId: w, activity: "Cashier", workDate: "2026-11-02", durationSec: 4 * 3600, notes: "closing\tshift" });
    addEntry(db, { workspaceId: w, activity: "Cashier", workDate: "2026-11-03", durationSec: 5400 });
    expect(copyPasteBlock(db, w, "2026-11-01", "2026-11-30")).toBe("2026-11-02\t4:00\tCashier\tclosing shift\n2026-11-03\t1:30\tCashier\t");
  });
});

describe("tasks", () => {
  it("creates, completes, filters and deletes", () => {
    const w = ws(db, "inc").id;
    const a = createTask(db, { workspaceId: w, title: "Write invoice", dueDate: "2026-12-04", priority: 1 });
    createTask(db, { workspaceId: w, title: "Later thing" });
    expect(listTasks(db, { workspaceId: w })).toHaveLength(2);
    expect(listTasks(db, { dueOnOrBefore: "2026-12-04" }).map((t) => t.title)).toEqual(["Write invoice"]);
    expect(setTaskStatus(db, a.id, "done").completedAt).toBeTruthy();
    expect(listTasks(db, { workspaceId: w })).toHaveLength(1);
    expect(listTasks(db, { workspaceId: w, includeDone: true })).toHaveLength(2);
    expect(setTaskStatus(db, a.id, "todo").completedAt).toBeNull();
    deleteTask(db, a.id);
    expect(listTasks(db, { workspaceId: w, includeDone: true })).toHaveLength(1);
  });

  it("validates input", () => {
    expect(() => createTask(db, { workspaceId: 1, title: "" })).toThrow(/name/);
    expect(() => createTask(db, { workspaceId: 1, title: "x", dueDate: "tomorrow" })).toThrow(/valid date/);
    expect(() => updateTask(db, 9999, { title: "x" })).toThrow(/not found/);
  });

  it("orders by due date then priority", () => {
    const w = ws(db, "inc").id;
    createTask(db, { workspaceId: w, title: "no date" });
    createTask(db, { workspaceId: w, title: "late", dueDate: "2026-12-09", priority: 1 });
    createTask(db, { workspaceId: w, title: "soon", dueDate: "2026-12-05", priority: 3 });
    expect(listTasks(db).map((t) => t.title)).toEqual(["soon", "late", "no date"]);
  });
});

describe("settings and projects", () => {
  it("validates settings", () => {
    expect(() => updateSettings(db, { timezone: "Mars/Phobos" })).toThrow();
    expect(() => updateSettings(db, { savingsMin: 0.9, savingsMax: 0.8 })).toThrow(/minimum/i);
    expect(() => updateSettings(db, { sheetId: "short" })).toThrow();
    expect(updateSettings(db, { personName: "Yara R", weeklyApplicationsGoal: 7 }).weeklyApplicationsGoal).toBe(7);
  });

  it("keeps the planning point inside the savings range", () => {
    expect(updateSettings(db, { savingsMin: 0.8, savingsMax: 0.9 }).savingsPlan).toBe(0.85);
  });

  it("reports today in the owner's zone", () => {
    expect(today(db, new Date("2026-12-04T03:30:00Z"))).toBe("2026-12-03");
  });

  it("resolves hourly rates: project override, else workspace default", () => {
    const inc = ws(db, "inc");
    const p = project(db, "One Off Apparel");
    expect(effectiveRate(p, inc)).toBe(2000);
    expect(effectiveRate(updateProject(db, p.id, { rateCents: 2600 }), inc)).toBe(2600);
    expect(effectiveRate(null, updateWorkspace(db, inc.id, { defaultRateCents: 2100 }))).toBe(2100);
  });

  it("creates projects and rejects duplicates", () => {
    const c = ws(db, "contracting");
    const p = createProject(db, { workspaceId: c.id, name: "Bakery site", billingType: "fixed", fixedPriceCents: 150000 });
    expect(p.invoiceLabel).toBe("Bakery site");
    expect(listProjects(db, { workspaceId: c.id })).toHaveLength(1);
    expect(() => createProject(db, { workspaceId: c.id, name: "Bakery site" })).toThrow(/UNIQUE/);
  });
});
