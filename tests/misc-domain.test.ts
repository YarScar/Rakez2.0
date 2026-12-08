import { describe, expect, it } from "vitest";
import { computeSplit } from "@/lib/domain/split";
import { followUpUrgency, goalProgress, isFollowUpDue, isStage, suggestedFollowUp } from "@/lib/domain/jobhunt";
import { endTime, firstOnOrAfter, occurrencesBetween, toRRule } from "@/lib/domain/recurring";
import { addDays, endOfWeek, isIsoDate, monthBounds, monthLabel, startOfWeek, todayIn, weekday } from "@/lib/domain/dates";

describe("dates", () => {
  it("validates ISO dates", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("26-1-1")).toBe(false);
  });
  it("finds week bounds starting Monday", () => {
    expect(startOfWeek("2026-12-03")).toBe("2026-11-30"); // Thursday
    expect(endOfWeek("2026-12-03")).toBe("2026-12-06");
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30"); // Sunday belongs to the prior Monday
  });
  it("handles month bounds and labels", () => {
    expect(monthBounds("2026-02")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(monthLabel("2026-11")).toBe("November 2026");
  });
  it("adds days across month ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekday("2026-12-04")).toBe(5);
  });
  it("computes today in a time zone", () => {
    const t = new Date("2026-12-04T03:30:00Z");
    expect(todayIn("America/New_York", t)).toBe("2026-12-03");
    expect(todayIn("UTC", t)).toBe("2026-12-04");
  });
});

describe("split (70-80% savings / 20-30% spending)", () => {
  it("computes budgets from earnings", () => {
    const r = computeSplit({ earnings: 400_000, taxSetAside: 100_000, spent: 80_000 });
    expect(r.savingsTarget).toBe(300_000);
    expect(r.spendingBudget).toBe(100_000);
    expect(r.spendingBudgetMin).toBe(80_000);
    expect(r.spendingBudgetMax).toBe(120_000);
    expect(r.freeSavings).toBe(200_000);
    expect(r.status).toBe("on-track");
    expect(r.remainingToSpend).toBe(20_000);
    expect(r.actualSavingsRate).toBeCloseTo(0.8);
  });
  it("flags overspending and underspending", () => {
    expect(computeSplit({ earnings: 100_000, taxSetAside: 0, spent: 35_000 }).status).toBe("over");
    expect(computeSplit({ earnings: 100_000, taxSetAside: 0, spent: 10_000 }).status).toBe("under");
  });
  it("copes with zero earnings", () => {
    const r = computeSplit({ earnings: 0, taxSetAside: 0, spent: 0 });
    expect(r.actualSavingsRate).toBe(0);
    expect(r.spendingBudget).toBe(0);
  });
});

describe("job hunt", () => {
  it("recognizes stages", () => {
    expect(isStage("interview")).toBe(true);
    expect(isStage("ghosted")).toBe(false);
  });
  it("suggests follow-up dates", () => {
    expect(suggestedFollowUp("applied", "2026-12-04")).toBe("2026-12-11");
    expect(suggestedFollowUp("interview", "2026-12-08")).toBe("2026-12-11");
    expect(suggestedFollowUp("offer", "2026-12-08")).toBeNull();
  });
  it("only nags about active, applied-or-later applications", () => {
    const base = { id: 1, followUpOn: "2026-12-01" };
    expect(isFollowUpDue({ ...base, stage: "applied" }, "2026-12-03")).toBe(true);
    expect(isFollowUpDue({ ...base, stage: "saved" }, "2026-12-03")).toBe(false);
    expect(isFollowUpDue({ ...base, stage: "rejected" }, "2026-12-03")).toBe(false);
    expect(isFollowUpDue({ id: 1, stage: "applied", followUpOn: null }, "2026-12-03")).toBe(false);
  });
  it("grades urgency", () => {
    expect(followUpUrgency("2026-12-01", "2026-12-03")).toBe("overdue");
    expect(followUpUrgency("2026-12-03", "2026-12-03")).toBe("today");
    expect(followUpUrgency("2026-12-05", "2026-12-03")).toBe("soon");
    expect(followUpUrgency("2026-12-20", "2026-12-03")).toBe("later");
  });
  it("caps goal progress at 1", () => {
    expect(goalProgress(3, 5)).toBeCloseTo(0.6);
    expect(goalProgress(9, 5)).toBe(1);
    expect(goalProgress(0, 0)).toBe(1);
  });
});

describe("recurring blocks", () => {
  const blocks = [{ id: 1, title: "Job applications", weekdays: [1, 5], startTime: "10:00", durationMin: 120 }];
  it("expands Monday/Friday blocks across a week", () => {
    const occ = occurrencesBetween(blocks, "2026-11-30", "2026-12-06");
    expect(occ.map((o) => o.date)).toEqual(["2026-11-30", "2026-12-04"]);
  });
  it("makes an RRULE", () => {
    expect(toRRule([5, 1])).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO,FR");
    expect(() => toRRule([])).toThrow();
  });
  it("computes end time and first date", () => {
    expect(endTime("10:00", 120)).toBe("12:00");
    expect(endTime("23:30", 60)).toBe("00:30");
    expect(firstOnOrAfter("2026-12-02", [1, 5])).toBe("2026-12-04");
  });
});
