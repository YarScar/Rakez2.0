import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/lib/db/client";
import { addIncome, addTransaction, DuplicateTransactionError, monthSummary, setSavingsTotal, spendingByCategory, yearToDate } from "@/lib/services/money";
import {
  addContact,
  addInterview,
  addNetworkingEvent,
  createApplication,
  followUpsDue,
  getApplication,
  listApplications,
  listEvents,
  markFollowedUp,
  moveStage,
  snoozeFollowUp,
  stageCounts,
  updateApplication,
  weeklyStats,
} from "@/lib/services/jobhunt";
import { addBlock, listBlocks, logBlockAsDone, upcoming } from "@/lib/services/blocks";
import { listEntries } from "@/lib/services/time";
import { getSettings, updateSettings } from "@/lib/services/settings";
import { testDb, ws } from "./helpers";

let db: DB;
beforeEach(async () => {
  db = await testDb();
});

describe("income and taxes", () => {
  const $ = (n: number) => Math.round(n * 100);

  it("rejects withholding larger than gross pay", async () => {
    await expect(addIncome(db, { workspaceId: (await ws(db, "job2")).id, receivedOn: "2026-11-15", kind: "w2", grossCents: 100, withheldCents: 200 })).rejects.toThrow(/withholding/i);
  });

  it("summarizes the year and projects a set-aside rate", async () => {
    await addIncome(db, { workspaceId: (await ws(db, "inc")).id, receivedOn: "2026-06-01", kind: "1099", grossCents: $(20_000) });
    await addIncome(db, { workspaceId: (await ws(db, "job2")).id, receivedOn: "2026-06-15", kind: "w2", grossCents: $(10_000), withheldCents: $(1500) });
    await addTransaction(db, { occurredOn: "2026-06-10", amountCents: $(500), merchant: "Figma", category: "Software & tools", kind: "business" });
    const ytd = await yearToDate(db, 2026, "2026-12-03");
    expect(ytd.gross1099).toBe($(20_000));
    expect(ytd.businessExpenses).toBe($(500));
    expect(ytd.netProfit).toBe($(19_500));
    expect(ytd.w2Gross).toBe($(10_000));
    expect(ytd.monthsElapsed).toBe(12);
    expect(ytd.estimate.setAsideRate).toBeGreaterThan(0.2);
    expect(ytd.estimate.setAsideRate).toBeLessThan(0.45);
  });

  it("splits a month into tax set-aside, savings target and spending budget", async () => {
    await addIncome(db, { workspaceId: (await ws(db, "inc")).id, receivedOn: "2026-11-30", kind: "1099", grossCents: $(2636) });
    await addIncome(db, { workspaceId: (await ws(db, "job2")).id, receivedOn: "2026-11-20", kind: "w2", grossCents: $(1000), withheldCents: $(120) });
    await addTransaction(db, { occurredOn: "2026-11-05", amountCents: $(40), merchant: "Cafe", category: "Food & coffee", kind: "want" });
    await addTransaction(db, { occurredOn: "2026-11-06", amountCents: $(300), merchant: "Laptop", category: "Equipment", kind: "business" });
    const m = await monthSummary(db, "2026-11", "2026-12-03");
    expect(m.gross1099).toBe($(2636));
    expect(m.w2Net).toBe($(880));
    expect(m.earnings).toBe($(3516));
    expect(m.spent).toBe($(40)); // business purchases are not personal spending
    expect(m.taxSetAside).toBeGreaterThan(0);
    expect(m.split.spendingBudget).toBe(Math.round($(3516) * 0.25));
    expect(m.split.status).toBe("under");
  });

  it("never sets aside less than the tax floor, and only uses it when the estimate is lower", async () => {
    await addIncome(db, { workspaceId: (await ws(db, "inc")).id, receivedOn: "2026-11-30", kind: "1099", grossCents: $(2436) });
    const low = await yearToDate(db, 2026, "2026-12-08");
    expect(low.estimate.setAsideRate).toBeLessThan(0.25); // SE + PA + Philly on a small income
    expect(low.setAsideRate).toBe(0.25);
    expect(low.floorApplied).toBe(true);
    expect((await monthSummary(db, "2026-11", "2026-12-08")).taxSetAside).toBe(Math.round($(2436) * 0.25));
    await updateSettings(db, { taxFloor: 0 });
    const exact = await yearToDate(db, 2026, "2026-12-08");
    expect(exact.setAsideRate).toBe(exact.estimate.setAsideRate);
    expect(exact.floorApplied).toBe(false);
  });

  it("stores hand adjustments (negative allowed) and rejects absurd values", async () => {
    expect((await getSettings(db)).balanceSavingsCents).toBe(0);
    await updateSettings(db, { balanceEarnedCents: $(300), balanceTaxCents: $(1200), balanceSavingsCents: $(5400.5), balanceSpendingCents: $(80) });
    const s = await getSettings(db);
    expect(s.balanceEarnedCents).toBe($(300));
    expect([s.balanceTaxCents, s.balanceSavingsCents, s.balanceSpendingCents]).toEqual([$(1200), $(5400.5), $(80)]);
    await expect(updateSettings(db, { balanceTaxCents: 1e15 })).rejects.toThrow();
  });

  it("splits new savings between taxes and savings at the set-aside rate", async () => {
    const r = await setSavingsTotal(db, { newTotalCents: $(1000), trackedCents: 0, today: "2026-12-08" });
    expect(r).toEqual({ delta: $(1000), toTax: $(250), toSavings: $(750) });
    let s = await getSettings(db);
    expect([s.balanceTaxCents, s.balanceSavingsCents]).toEqual([$(250), $(750)]);
    // The change is measured against what the card showed, and only that change is split.
    await setSavingsTotal(db, { newTotalCents: $(1750), trackedCents: 0, today: "2026-12-08" });
    s = await getSettings(db);
    expect([s.balanceTaxCents, s.balanceSavingsCents]).toEqual([$(500), $(1500)]); // typed 1750 over a card showing 750: +1000 split 25/75
    await setSavingsTotal(db, { newTotalCents: $(750), trackedCents: 0, today: "2026-12-08" });
    s = await getSettings(db);
    expect([s.balanceTaxCents, s.balanceSavingsCents]).toEqual([$(312.5), $(937.5)]); // card showed 1500, typed 750: -750 taken out 25/75
  });

  it("respects changed savings targets", async () => {
    await addIncome(db, { workspaceId: (await ws(db, "inc")).id, receivedOn: "2026-11-30", kind: "1099", grossCents: $(1000) });
    await updateSettings(db, { savingsMin: 0.6, savingsMax: 0.7 });
    expect((await monthSummary(db, "2026-11", "2026-12-03")).split.spendingBudget).toBe($(350));
  });

  it("groups personal spending by category", async () => {
    await addTransaction(db, { occurredOn: "2026-11-05", amountCents: 500, merchant: "A", category: "Food & coffee", kind: "want" });
    await addTransaction(db, { occurredOn: "2026-11-06", amountCents: 700, merchant: "B", category: "Food & coffee", kind: "want" });
    await addTransaction(db, { occurredOn: "2026-11-07", amountCents: 900, merchant: "C", category: "Transport", kind: "need" });
    expect(await spendingByCategory(db, "2026-11-01", "2026-11-30")).toEqual([
      { category: "Food & coffee", cents: 1200, count: 2 },
      { category: "Transport", cents: 900, count: 1 },
    ]);
  });

  it("is ready for imports: duplicate external ids are rejected", async () => {
    const t = { occurredOn: "2026-11-05", amountCents: 500, merchant: "A", category: "Other", kind: "want", source: "csv", externalId: "stmt-1-row-7" };
    await addTransaction(db, t);
    await expect(addTransaction(db, t)).rejects.toThrow(DuplicateTransactionError);
    await addTransaction(db, { ...t, source: "plaid" }); // same id from a different source is fine
  });

  it("validates transactions", async () => {
    await expect(addTransaction(db, { occurredOn: "2026-11-05", amountCents: 0, merchant: "A", category: "x", kind: "want" })).rejects.toThrow(/amount/i);
    await expect(addTransaction(db, { occurredOn: "2026-11-05", amountCents: 5, merchant: "A", category: "x", kind: "luxury" })).rejects.toThrow();
  });
});

describe("job hunt", () => {
  const T = "2026-12-03";

  it("tracks an application through the pipeline with follow-ups", async () => {
    const a = await createApplication(db, { company: "Acme", role: "Designer", stage: "applied" }, T);
    expect(a.appliedOn).toBe(T);
    expect(a.followUpOn).toBe("2026-12-10");
    const screen = await moveStage(db, a.id, "screen", "2026-12-08");
    expect(screen.followUpOn).toBe("2026-12-11");
    const offer = await moveStage(db, a.id, "offer", "2026-12-20");
    expect(offer.followUpOn).toBeNull();
    expect((await listEvents(db, a.id)).map((e) => e.kind)).toEqual(["stage", "stage", "created"]);
  });

  it("saved jobs have no applied date or follow-up until they are applied to", async () => {
    const a = await createApplication(db, { company: "Beta", role: "PM" }, T);
    expect(a.stage).toBe("saved");
    expect(a.appliedOn).toBeNull();
    expect(a.followUpOn).toBeNull();
    const applied = await moveStage(db, a.id, "applied", "2026-12-04");
    expect(applied.appliedOn).toBe("2026-12-04");
  });

  it("surfaces only due follow-ups, and clears them when done", async () => {
    const a = await createApplication(db, { company: "Acme", role: "Designer", stage: "applied", appliedOn: "2026-11-20" }, T);
    await createApplication(db, { company: "Later", role: "X", stage: "applied" }, T);
    expect((await followUpsDue(db, T)).map((x) => x.company)).toEqual(["Acme"]);
    await snoozeFollowUp(db, a.id, "2026-12-10");
    expect(await followUpsDue(db, T)).toHaveLength(0);
    await snoozeFollowUp(db, a.id, "2026-12-01");
    await markFollowedUp(db, a.id, T);
    expect(await followUpsDue(db, T)).toHaveLength(0);
    expect((await listEvents(db, a.id))[0]!.kind).toBe("follow-up");
  });

  it("scheduling an interview moves the application to Interview", async () => {
    const a = await createApplication(db, { company: "Acme", role: "Designer", stage: "applied" }, T);
    await addInterview(db, { applicationId: a.id, scheduledOn: "2026-12-08", scheduledTime: "10:00", kind: "Panel", prepNotes: "Research the team" }, T);
    expect((await getApplication(db, a.id))!.stage).toBe("interview");
    expect((await stageCounts(db)).interview).toBe(1);
  });

  it("validates links, emails and dates", async () => {
    await expect(createApplication(db, { company: "A", role: "B", url: "javascript:alert(1)" }, T)).rejects.toThrow(/http/);
    await expect(addContact(db, { name: "Pat", email: "nope" })).rejects.toThrow(/email/);
    await expect(addInterview(db, { applicationId: 1, scheduledOn: "2026-12-08", scheduledTime: "25:00" }, T)).rejects.toThrow();
    await expect(createApplication(db, { company: "", role: "B" }, T)).rejects.toThrow(/company/i);
  });

  it("updates fields without changing the stage", async () => {
    const a = await createApplication(db, { company: "Acme", role: "Designer" }, T);
    const u = await updateApplication(db, a.id, { notes: "Referred by Pat", salaryNote: "$60-70k", stage: "offer" });
    expect(u.notes).toBe("Referred by Pat");
    expect(u.stage).toBe("saved");
    expect(await listApplications(db)).toHaveLength(1);
  });

  it("logs networking events as job-hunt time", async () => {
    const ev = await addNetworkingEvent(db, { name: "Philly Tech Meetup", eventDate: "2026-12-02", durationSec: 7200, location: "Old City" });
    expect(ev.durationSec).toBe(7200);
    const entries = await listEntries(db, { workspaceId: (await ws(db, "jobhunt")).id });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ activity: "Networking", durationSec: 7200 });
  });

  it("computes weekly stats against the goals", async () => {
    await createApplication(db, { company: "A", role: "x", stage: "applied", appliedOn: "2026-12-01" }, T);
    await createApplication(db, { company: "B", role: "x", stage: "applied", appliedOn: "2026-11-20" }, T);
    await createApplication(db, { company: "C", role: "x" }, T); // saved: not counted as sent
    await addNetworkingEvent(db, { name: "Mixer", eventDate: "2026-12-02", durationSec: 3600 });
    const s = await weeklyStats(db, T);
    expect(s.weekStart).toBe("2026-11-30");
    expect(s.applicationsSent).toBe(1);
    expect(s.applicationsGoal).toBe(5);
    expect(s.networkingEvents).toBe(1);
    expect(s.hoursSec).toBe(3600);
    expect(s.hoursGoalSec).toBe(4 * 3600);
  });
});

describe("recurring Monday/Friday blocks", () => {
  it("seeds the 2-hour Mon/Fri application block", async () => {
    const [b] = await listBlocks(db);
    expect(b).toMatchObject({ title: "Job applications", weekdays: [1, 5], durationMin: 120 });
  });

  it("lists this week's occurrences and logs one as done", async () => {
    const occ = await upcoming(db, "2026-11-30", "2026-12-06");
    expect(occ.map((o) => o.date)).toEqual(["2026-11-30", "2026-12-04"]);
    const e = await logBlockAsDone(db, occ[0]!.blockId, "2026-11-30");
    expect(e.durationSec).toBe(7200);
    expect(e.activity).toBe("Applications");
  });

  it("validates new blocks", async () => {
    await expect(addBlock(db, { title: "x", weekdays: [], startTime: "10:00", durationMin: 60, workspaceId: 1 })).rejects.toThrow(/day/);
    await expect(addBlock(db, { title: "x", weekdays: [2], startTime: "10am", durationMin: 60, workspaceId: 1 })).rejects.toThrow();
    expect((await addBlock(db, { title: "Networking", weekdays: [3, 3, 2], startTime: "18:00", durationMin: 90, workspaceId: (await ws(db, "jobhunt")).id })).weekdays).toEqual([2, 3]);
  });
});
