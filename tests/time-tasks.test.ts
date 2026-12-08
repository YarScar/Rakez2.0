import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/lib/db/client";
import { addEntry, copyPasteBlock, deleteEntry, elapsedSeconds, getRunning, listEntries, LockedEntryError, secondsByWorkspace, startTimer, stopTimer, updateEntry } from "@/lib/services/time";
import { createTask, deleteTask, listTasks, setTaskStatus, updateTask } from "@/lib/services/tasks";
import { getSettings, today, updateSettings } from "@/lib/services/settings";
import { createProject, effectiveRate, listProjects, updateProject, updateWorkspace } from "@/lib/services/workspaces";
import { project, testDb, ws } from "./helpers";

let db: DB;
beforeEach(async () => {
  db = await testDb();
});

describe("seed", () => {
  it("creates the five workspaces with the owner's rates", async () => {
    expect((await ws(db, "inc")).defaultRateCents).toBe(2000);
    expect((await ws(db, "job2")).defaultRateCents).toBe(2200);
    expect((await ws(db, "contracting")).defaultRateCents).toBe(2500);
    expect((await ws(db, "job2")).incomeType).toBe("w2");
    expect((await getSettings(db)).personName).toBe("Yara");
  });
  it("is idempotent", async () => {
    const again = await testDb();
    expect(again).toBeTruthy();
  });
});

describe("timer", () => {
  const t0 = new Date("2026-12-03T15:00:00Z"); // 10:00 in New York

  it("starts, ticks and stops with the right duration and work date", async () => {
    const e = await startTimer(db, { workspaceId: (await ws(db, "inc")).id, projectId: (await project(db, "One Off Apparel")).id, activity: "Development" }, t0);
    expect(e.isRunning).toBe(true);
    expect(e.workDate).toBe("2026-12-03");
    expect(elapsedSeconds(e, new Date(t0.getTime() + 90_000))).toBe(90);
    const done = (await stopTimer(db, new Date(t0.getTime() + 5_400_000)))!;
    expect(done.isRunning).toBe(false);
    expect(done.durationSec).toBe(5400);
    expect(await getRunning(db)).toBeNull();
  });

  it("uses the owner's time zone for the work date (late evening stays on the same day)", async () => {
    const late = new Date("2026-12-04T03:30:00Z"); // 10:30 PM Dec 3 in New York
    expect((await startTimer(db, { workspaceId: (await ws(db, "inc")).id, activity: "Misc" }, late)).workDate).toBe("2026-12-03");
  });

  it("switching timers stops the previous one automatically", async () => {
    const a = await startTimer(db, { workspaceId: (await ws(db, "inc")).id, activity: "Misc" }, t0);
    const b = await startTimer(db, { workspaceId: (await ws(db, "contracting")).id, activity: "Scoping" }, new Date(t0.getTime() + 600_000));
    expect((await getRunning(db))?.id).toBe(b.id);
    expect((await listEntries(db)).find((e) => e.id === a.id)?.durationSec).toBe(600);
  });

  it("stopping with nothing running is a no-op", async () => {
    expect(await stopTimer(db)).toBeNull();
  });

  it("rounds to the configured increment on stop", async () => {
    await updateSettings(db, { roundMinutes: 15 });
    await startTimer(db, { workspaceId: (await ws(db, "inc")).id, activity: "Misc" }, t0);
    expect((await stopTimer(db, new Date(t0.getTime() + 38 * 60_000)))!.durationSec).toBe(45 * 60);
  });

  it("rejects a project from another workspace", async () => {
    await expect(startTimer(db, { workspaceId: (await ws(db, "contracting")).id, projectId: (await project(db, "One Off Apparel")).id, activity: "Misc" })).rejects.toThrow(/different workspace/);
  });
});

describe("manual entries", () => {
  const base = async () => ({ workspaceId: (await ws(db, "inc")).id, projectId: (await project(db, "One Off Apparel")).id, activity: "Development", workDate: "2026-11-12", durationSec: 5400 });

  it("adds, lists and totals", async () => {
    await addEntry(db, await base());
    await addEntry(db, { ...(await base()), workspaceId: (await ws(db, "job2")).id, projectId: null, durationSec: 3600 });
    expect(await listEntries(db, { from: "2026-11-01", to: "2026-11-30" })).toHaveLength(2);
    const totals = await secondsByWorkspace(db, "2026-11-01", "2026-11-30");
    expect(totals.find((t) => t.label === "Launchpad Inc.")?.seconds).toBe(5400);
    expect(totals.find((t) => t.label === "Part-time job #2")?.seconds).toBe(3600);
  });

  it.each([
    [{ durationSec: 0 }, /duration/i],
    [{ durationSec: 25 * 3600 }, /24 hours/],
    [{ workDate: "2026-02-30" }, /valid date/],
    [{ activity: "  " }, /activity/i],
  ])("validates %j", async (bad, message) => {
    await expect(addEntry(db, { ...(await base()), ...bad })).rejects.toThrow(message);
  });

  it("updates and deletes unlocked entries", async () => {
    const e = await addEntry(db, await base());
    expect((await updateEntry(db, e.id, { durationSec: 3600, notes: "fixed" })).durationSec).toBe(3600);
    await deleteEntry(db, e.id);
    expect(await listEntries(db)).toHaveLength(0);
  });

  it("locks entries that were sent to the sheet", async () => {
    const e = await addEntry(db, await base());
    await db.prepare("UPDATE time_entries SET sheet_pushed_at = '2026-12-01T00:00:00Z' WHERE id = ?").run(e.id);
    await expect(updateEntry(db, e.id, { durationSec: 60 })).rejects.toThrow(LockedEntryError);
    await expect(deleteEntry(db, e.id)).rejects.toThrow(LockedEntryError);
  });

  it("builds a tab-separated copy/paste block for job #2", async () => {
    const w = (await ws(db, "job2")).id;
    await addEntry(db, { workspaceId: w, activity: "Cashier", workDate: "2026-11-02", durationSec: 4 * 3600, notes: "closing\tshift" });
    await addEntry(db, { workspaceId: w, activity: "Cashier", workDate: "2026-11-03", durationSec: 5400 });
    expect(await copyPasteBlock(db, w, "2026-11-01", "2026-11-30")).toBe("2026-11-02\t4:00\tCashier\tclosing shift\n2026-11-03\t1:30\tCashier\t");
  });
});

describe("tasks", () => {
  it("creates, completes, filters and deletes", async () => {
    const w = (await ws(db, "inc")).id;
    const a = await createTask(db, { workspaceId: w, title: "Write invoice", dueDate: "2026-12-04", priority: 1 });
    await createTask(db, { workspaceId: w, title: "Later thing" });
    expect(await listTasks(db, { workspaceId: w })).toHaveLength(2);
    expect((await listTasks(db, { dueOnOrBefore: "2026-12-04" })).map((t) => t.title)).toEqual(["Write invoice"]);
    expect((await setTaskStatus(db, a.id, "done")).completedAt).toBeTruthy();
    expect(await listTasks(db, { workspaceId: w })).toHaveLength(1);
    expect(await listTasks(db, { workspaceId: w, includeDone: true })).toHaveLength(2);
    expect((await setTaskStatus(db, a.id, "todo")).completedAt).toBeNull();
    await deleteTask(db, a.id);
    expect(await listTasks(db, { workspaceId: w, includeDone: true })).toHaveLength(1);
  });

  it("validates input", async () => {
    await expect(createTask(db, { workspaceId: 1, title: "" })).rejects.toThrow(/name/);
    await expect(createTask(db, { workspaceId: 1, title: "x", dueDate: "tomorrow" })).rejects.toThrow(/valid date/);
    await expect(updateTask(db, 9999, { title: "x" })).rejects.toThrow(/not found/);
  });

  it("edits a task: notes, date, priority, and moving it to another workspace", async () => {
    const inc = await ws(db, "inc");
    const hunt = await ws(db, "jobhunt");
    const t = await createTask(db, { workspaceId: inc.id, title: "Send thank you", dueDate: "2026-12-08" });

    const edited = await updateTask(db, t.id, { notes: "after the interview", dueDate: "2026-12-10", priority: 1 });
    expect([edited.notes, edited.dueDate, edited.priority]).toEqual(["after the interview", "2026-12-10", 1]);
    expect((await updateTask(db, t.id, { dueDate: null })).dueDate).toBeNull(); // clearing the date

    // Wrong label: move it to the right workspace.
    const moved = await updateTask(db, t.id, { workspaceId: hunt.id });
    expect(moved.workspaceId).toBe(hunt.id);
    expect(moved.title).toBe("Send thank you"); // everything else is kept
  });

  it("keeps a task's project inside its workspace", async () => {
    const inc = await ws(db, "inc");
    const hunt = await ws(db, "jobhunt");
    const p = (await listProjects(db, { includeDone: true })).find((x) => x.workspaceId === inc.id)!;
    const t = await createTask(db, { workspaceId: inc.id, projectId: p.id, title: "Project task" });
    // Moving to another workspace drops the old project instead of leaving a mismatch.
    expect((await updateTask(db, t.id, { workspaceId: hunt.id })).projectId).toBeNull();
    // A project from a different workspace is refused.
    await expect(updateTask(db, t.id, { projectId: p.id })).rejects.toThrow(/different workspace/);
  });

  it("orders by due date then priority", async () => {
    const w = (await ws(db, "inc")).id;
    await createTask(db, { workspaceId: w, title: "no date" });
    await createTask(db, { workspaceId: w, title: "late", dueDate: "2026-12-09", priority: 1 });
    await createTask(db, { workspaceId: w, title: "soon", dueDate: "2026-12-05", priority: 3 });
    expect((await listTasks(db)).map((t) => t.title)).toEqual(["soon", "late", "no date"]);
  });
});

describe("settings and projects", () => {
  it("validates settings", async () => {
    await expect(updateSettings(db, { timezone: "Mars/Phobos" })).rejects.toThrow();
    await expect(updateSettings(db, { savingsMin: 0.9, savingsMax: 0.8 })).rejects.toThrow(/minimum/i);
    await expect(updateSettings(db, { sheetId: "short" })).rejects.toThrow();
    expect((await updateSettings(db, { personName: "Yara R", weeklyApplicationsGoal: 7 })).weeklyApplicationsGoal).toBe(7);
  });

  it("keeps the planning point inside the savings range", async () => {
    expect((await updateSettings(db, { savingsMin: 0.8, savingsMax: 0.9 })).savingsPlan).toBe(0.85);
  });

  it("reports today in the owner's zone", async () => {
    expect(await today(db, new Date("2026-12-04T03:30:00Z"))).toBe("2026-12-03");
  });

  it("resolves hourly rates: project override, else workspace default", async () => {
    const inc = await ws(db, "inc");
    const p = await project(db, "One Off Apparel");
    expect(effectiveRate(p, inc)).toBe(2000);
    expect(effectiveRate(await updateProject(db, p.id, { rateCents: 2600 }), inc)).toBe(2600);
    expect(effectiveRate(null, await updateWorkspace(db, inc.id, { defaultRateCents: 2100 }))).toBe(2100);
  });

  it("creates projects and rejects duplicates", async () => {
    const c = await ws(db, "contracting");
    const p = await createProject(db, { workspaceId: c.id, name: "Bakery site", billingType: "fixed", fixedPriceCents: 150000 });
    expect(p.invoiceLabel).toBe("Bakery site");
    expect(await listProjects(db, { workspaceId: c.id })).toHaveLength(1);
    await expect(createProject(db, { workspaceId: c.id, name: "Bakery site" })).rejects.toThrow(/unique/i);
  });
});
