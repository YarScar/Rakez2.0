import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/lib/db/client";
import { addIncome, addTransaction, DuplicateTransactionError, monthSummary, spendingByCategory, yearToDate } from "@/lib/services/money";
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
import { updateSettings } from "@/lib/services/settings";
import { testDb, ws } from "./helpers";

let db: DB;
beforeEach(() => {
  db = testDb();
});

describe("income and taxes", () => {
  const $ = (n: number) => Math.round(n * 100);

  it("rejects withholding larger than gross pay", () => {
    expect(() => addIncome(db, { workspaceId: ws(db, "job2").id, receivedOn: "2026-11-15", kind: "w2", grossCents: 100, withheldCents: 200 })).toThrow(/withholding/i);
  });

  it("summarizes the year and projects a set-aside rate", () => {
    addIncome(db, { workspaceId: ws(db, "inc").id, receivedOn: "2026-06-01", kind: "1099", grossCents: $(20_000) });
    addIncome(db, { workspaceId: ws(db, "job2").id, receivedOn: "2026-06-15", kind: "w2", grossCents: $(10_000), withheldCents: $(1500) });
    addTransaction(db, { occurredOn: "2026-06-10", amountCents: $(500), merchant: "Figma", category: "Software & tools", kind: "business" });
    const ytd = yearToDate(db, 2026, "2026-12-03");
    expect(ytd.gross1099).toBe($(20_000));
    expect(ytd.businessExpenses).toBe($(500));
    expect(ytd.netProfit).toBe($(19_500));
    expect(ytd.w2Gross).toBe($(10_000));
    expect(ytd.monthsElapsed).toBe(12);
    expect(ytd.estimate.setAsideRate).toBeGreaterThan(0.2);
    expect(ytd.estimate.setAsideRate).toBeLessThan(0.45);
  });

  it("splits a month into tax set-aside, savings target and spending budget", () => {
    addIncome(db, { workspaceId: ws(db, "inc").id, receivedOn: "2026-11-30", kind: "1099", grossCents: $(2636) });
    addIncome(db, { workspaceId: ws(db, "job2").id, receivedOn: "2026-11-20", kind: "w2", grossCents: $(1000), withheldCents: $(120) });
    addTransaction(db, { occurredOn: "2026-11-05", amountCents: $(40), merchant: "Cafe", category: "Food & coffee", kind: "want" });
    addTransaction(db, { occurredOn: "2026-11-06", amountCents: $(300), merchant: "Laptop", category: "Equipment", kind: "business" });
    const m = monthSummary(db, "2026-11", "2026-12-03");
    expect(m.gross1099).toBe($(2636));
    expect(m.w2Net).toBe($(880));
    expect(m.earnings).toBe($(3516));
    expect(m.spent).toBe($(40)); // business purchases are not personal spending
    expect(m.taxSetAside).toBeGreaterThan(0);
    expect(m.split.spendingBudget).toBe(Math.round($(3516) * 0.25));
    expect(m.split.status).toBe("under");
  });

  it("respects changed savings targets", () => {
    addIncome(db, { workspaceId: ws(db, "inc").id, receivedOn: "2026-11-30", kind: "1099", grossCents: $(1000) });
    updateSettings(db, { savingsMin: 0.6, savingsMax: 0.7 });
    expect(monthSummary(db, "2026-11", "2026-12-03").split.spendingBudget).toBe($(350));
  });

  it("groups personal spending by category", () => {
    addTransaction(db, { occurredOn: "2026-11-05", amountCents: 500, merchant: "A", category: "Food & coffee", kind: "want" });
    addTransaction(db, { occurredOn: "2026-11-06", amountCents: 700, merchant: "B", category: "Food & coffee", kind: "want" });
    addTransaction(db, { occurredOn: "2026-11-07", amountCents: 900, merchant: "C", category: "Transport", kind: "need" });
    expect(spendingByCategory(db, "2026-11-01", "2026-11-30")).toEqual([
      { category: "Food & coffee", cents: 1200, count: 2 },
      { category: "Transport", cents: 900, count: 1 },
    ]);
  });

  it("is ready for imports: duplicate external ids are rejected", () => {
    const t = { occurredOn: "2026-11-05", amountCents: 500, merchant: "A", category: "Other", kind: "want", source: "csv", externalId: "stmt-1-row-7" };
    addTransaction(db, t);
    expect(() => addTransaction(db, t)).toThrow(DuplicateTransactionError);
    addTransaction(db, { ...t, source: "plaid" }); // same id from a different source is fine
  });

  it("validates transactions", () => {
    expect(() => addTransaction(db, { occurredOn: "2026-11-05", amountCents: 0, merchant: "A", category: "x", kind: "want" })).toThrow(/amount/i);
    expect(() => addTransaction(db, { occurredOn: "2026-11-05", amountCents: 5, merchant: "A", category: "x", kind: "luxury" })).toThrow();
  });
});

describe("job hunt", () => {
  const T = "2026-12-03";

  it("tracks an application through the pipeline with follow-ups", () => {
    const a = createApplication(db, { company: "Acme", role: "Designer", stage: "applied" }, T);
    expect(a.appliedOn).toBe(T);
    expect(a.followUpOn).toBe("2026-12-10");
    const screen = moveStage(db, a.id, "screen", "2026-12-08");
    expect(screen.followUpOn).toBe("2026-12-11");
    const offer = moveStage(db, a.id, "offer", "2026-12-20");
    expect(offer.followUpOn).toBeNull();
    expect(listEvents(db, a.id).map((e) => e.kind)).toEqual(["stage", "stage", "created"]);
  });

  it("saved jobs have no applied date or follow-up until they are applied to", () => {
    const a = createApplication(db, { company: "Beta", role: "PM" }, T);
    expect(a.stage).toBe("saved");
    expect(a.appliedOn).toBeNull();
    expect(a.followUpOn).toBeNull();
    const applied = moveStage(db, a.id, "applied", "2026-12-04");
    expect(applied.appliedOn).toBe("2026-12-04");
  });

  it("surfaces only due follow-ups, and clears them when done", () => {
    const a = createApplication(db, { company: "Acme", role: "Designer", stage: "applied", appliedOn: "2026-11-20" }, T);
    createApplication(db, { company: "Later", role: "X", stage: "applied" }, T);
    expect(followUpsDue(db, T).map((x) => x.company)).toEqual(["Acme"]);
    snoozeFollowUp(db, a.id, "2026-12-10");
    expect(followUpsDue(db, T)).toHaveLength(0);
    snoozeFollowUp(db, a.id, "2026-12-01");
    markFollowedUp(db, a.id, T);
    expect(followUpsDue(db, T)).toHaveLength(0);
    expect(listEvents(db, a.id)[0]!.kind).toBe("follow-up");
  });

  it("scheduling an interview moves the application to Interview", () => {
    const a = createApplication(db, { company: "Acme", role: "Designer", stage: "applied" }, T);
    addInterview(db, { applicationId: a.id, scheduledOn: "2026-12-08", scheduledTime: "10:00", kind: "Panel", prepNotes: "Research the team" }, T);
    expect(getApplication(db, a.id)!.stage).toBe("interview");
    expect(stageCounts(db).interview).toBe(1);
  });

  it("validates links, emails and dates", () => {
    expect(() => createApplication(db, { company: "A", role: "B", url: "javascript:alert(1)" }, T)).toThrow(/http/);
    expect(() => addContact(db, { name: "Pat", email: "nope" })).toThrow(/email/);
    expect(() => addInterview(db, { applicationId: 1, scheduledOn: "2026-12-08", scheduledTime: "25:00" }, T)).toThrow();
    expect(() => createApplication(db, { company: "", role: "B" }, T)).toThrow(/company/i);
  });

  it("updates fields without changing the stage", () => {
    const a = createApplication(db, { company: "Acme", role: "Designer" }, T);
    const u = updateApplication(db, a.id, { notes: "Referred by Pat", salaryNote: "$60-70k", stage: "offer" });
    expect(u.notes).toBe("Referred by Pat");
    expect(u.stage).toBe("saved");
    expect(listApplications(db)).toHaveLength(1);
  });

  it("logs networking events as job-hunt time", () => {
    const ev = addNetworkingEvent(db, { name: "Philly Tech Meetup", eventDate: "2026-12-02", durationSec: 7200, location: "Old City" });
    expect(ev.durationSec).toBe(7200);
    const entries = listEntries(db, { workspaceId: ws(db, "jobhunt").id });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ activity: "Networking", durationSec: 7200 });
  });

  it("computes weekly stats against the goals", () => {
    createApplication(db, { company: "A", role: "x", stage: "applied", appliedOn: "2026-12-01" }, T);
    createApplication(db, { company: "B", role: "x", stage: "applied", appliedOn: "2026-11-20" }, T);
    createApplication(db, { company: "C", role: "x" }, T); // saved: not counted as sent
    addNetworkingEvent(db, { name: "Mixer", eventDate: "2026-12-02", durationSec: 3600 });
    const s = weeklyStats(db, T);
    expect(s.weekStart).toBe("2026-11-30");
    expect(s.applicationsSent).toBe(1);
    expect(s.applicationsGoal).toBe(5);
    expect(s.networkingEvents).toBe(1);
    expect(s.hoursSec).toBe(3600);
    expect(s.hoursGoalSec).toBe(4 * 3600);
  });
});

describe("recurring Monday/Friday blocks", () => {
  it("seeds the 2-hour Mon/Fri application block", () => {
    const [b] = listBlocks(db);
    expect(b).toMatchObject({ title: "Job applications", weekdays: [1, 5], durationMin: 120 });
  });

  it("lists this week's occurrences and logs one as done", () => {
    const occ = upcoming(db, "2026-11-30", "2026-12-06");
    expect(occ.map((o) => o.date)).toEqual(["2026-11-30", "2026-12-04"]);
    const e = logBlockAsDone(db, occ[0]!.blockId, "2026-11-30");
    expect(e.durationSec).toBe(7200);
    expect(e.activity).toBe("Applications");
  });

  it("validates new blocks", () => {
    expect(() => addBlock(db, { title: "x", weekdays: [], startTime: "10:00", durationMin: 60, workspaceId: 1 })).toThrow(/day/);
    expect(() => addBlock(db, { title: "x", weekdays: [2], startTime: "10am", durationMin: 60, workspaceId: 1 })).toThrow();
    expect(addBlock(db, { title: "Networking", weekdays: [3, 3, 2], startTime: "18:00", durationMin: 90, workspaceId: ws(db, "jobhunt").id }).weekdays).toEqual([2, 3]);
  });
});
