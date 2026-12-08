import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/lib/db/client";
import { addIncome, addTransaction, DuplicateTransactionError, addTaxPayment, getBalances, listIncome, listTaxPayments, monthSummary, resetMoney, setBalance, setMonthlyIncome, spendingByCategory, taxOwed, upsertIncome, yearToDate } from "@/lib/services/money";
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

  it("starts balances from what you have today, then income and spending move them", async () => {
    const inc = (await ws(db, "inc")).id;
    expect(await getBalances(db, "2026-12-08")).toMatchObject({ startDate: null, taxCents: 0, regularCents: 0, spendingCents: 0 });

    await setBalance(db, "tax", $(2149.75), "2026-12-08");
    await setBalance(db, "regular", $(16425.18), "2026-12-08");
    await setBalance(db, "spending", $(730.23), "2026-12-08");
    const start = await getBalances(db, "2026-12-08");
    expect([start.taxCents, start.regularCents, start.spendingCents]).toEqual([$(2149.75), $(16425.18), $(730.23)]);
    expect(start.totalSavingsCents).toBe($(18574.93));

    // Income on the start day is already in those numbers; later income is split.
    await addIncome(db, { workspaceId: inc, receivedOn: "2026-12-08", kind: "1099", grossCents: $(5000) });
    expect((await getBalances(db, "2026-12-08")).totalSavingsCents).toBe($(18574.93));
    await addIncome(db, { workspaceId: inc, receivedOn: "2026-12-20", kind: "1099", grossCents: $(2000) });
    const after = await getBalances(db, "2026-12-21");
    // The tax balance grows by how much the full estimate rose: tax on 7,000 minus tax on 5,000.
    const rise = (await taxOwed(db, 2026)).netOwed - (await taxOwed(db, 2026, "2026-12-08")).netOwed;
    expect(rise).toBeGreaterThan($(400));
    expect(after.taxCents).toBe($(2149.75) + rise);
    expect(after.regularCents).toBe($(16425.18) + $(1500) - rise); // 75% of 2000 is savings, minus the tax part
    expect(after.spendingCents).toBe($(730.23) + $(500)); // the other 25%
    await addTransaction(db, { occurredOn: "2026-12-22", amountCents: $(100), merchant: "Cafe", category: "Food & coffee", kind: "want" });
    expect((await getBalances(db, "2026-12-22")).spendingCents).toBe($(730.23) + $(500) - $(100));

    // Editing a card later sets it to exactly what you type.
    await setBalance(db, "regular", $(17000), "2026-12-22");
    expect((await getBalances(db, "2026-12-22")).regularCents).toBe($(17000));
  });

  it("logs one total per job per month and replaces it when saved again", async () => {
    const inc = (await ws(db, "inc")).id;
    const job2 = (await ws(db, "job2")).id;
    const first = await setMonthlyIncome(db, { workspaceId: inc, month: "2027-01", grossCents: $(2636) });
    expect(first.income).toMatchObject({ kind: "1099", receivedOn: "2027-01-31", grossCents: $(2636), note: "Monthly total" });
    const again = await setMonthlyIncome(db, { workspaceId: inc, month: "2027-01", grossCents: $(3000) });
    expect(again.replaced).toBe(true);
    expect((await listIncome(db, "2027-01-01", "2027-01-31")).map((x) => x.grossCents)).toEqual([$(3000)]);

    const w2 = await setMonthlyIncome(db, { workspaceId: job2, month: "2027-01", grossCents: $(1000), withheldCents: $(120) });
    expect(w2.income).toMatchObject({ kind: "w2", withheldCents: $(120) });
    await setMonthlyIncome(db, { workspaceId: inc, month: "2027-01", grossCents: 0 }); // 0 removes the month
    expect((await listIncome(db, "2027-01-01", "2027-01-31")).map((x) => x.kind)).toEqual(["w2"]);
    await expect(setMonthlyIncome(db, { workspaceId: (await ws(db, "personal")).id, month: "2027-01", grossCents: $(5) })).rejects.toThrow();
  });

  it("resets money to zero; past months feed the tax estimate but not the balances", async () => {
    const inc = (await ws(db, "inc")).id;
    await setBalance(db, "tax", $(2149.75), "2026-12-08");
    await addIncome(db, { workspaceId: inc, receivedOn: "2026-12-20", kind: "1099", grossCents: $(2436) });
    await addTransaction(db, { occurredOn: "2026-12-22", amountCents: $(40), merchant: "Cafe", category: "Food & coffee", kind: "want" });

    expect(await resetMoney(db, "2026-12-08")).toEqual({ incomes: 1, transactions: 1 });
    expect(await getBalances(db, "2026-12-08")).toMatchObject({ taxCents: 0, regularCents: 0, spendingCents: 0, totalSavingsCents: 0 });
    expect(await listIncome(db, "2000-01-01", "2099-12-31")).toEqual([]);

    // Past months are for the tax estimate: balances stay at zero.
    await setMonthlyIncome(db, { workspaceId: inc, month: "2026-09", grossCents: $(4000) });
    await setMonthlyIncome(db, { workspaceId: (await ws(db, "job2")).id, month: "2026-10", grossCents: $(1000), withheldCents: $(100) });
    const b = await getBalances(db, "2026-12-08");
    expect([b.taxCents, b.regularCents, b.spendingCents]).toEqual([0, 0, 0]);
    const ytd = await yearToDate(db, 2026, "2026-12-08");
    expect([ytd.gross1099, ytd.w2Gross]).toEqual([$(4000), $(1000)]);

    // Income after the reset day does move them.
    await setMonthlyIncome(db, { workspaceId: inc, month: "2026-12", grossCents: $(2000) });
    expect((await getBalances(db, "2026-12-08")).totalSavingsCents).toBe($(1500));
    expect((await ws(db, "inc")).id).toBe(inc); // other data survives a money reset
  });

  it("imports a dated payment once, even if the same receipt is imported again", async () => {
    const inc = (await ws(db, "inc")).id;
    const pay = { workspaceId: inc, receivedOn: "2026-10-15", kind: "1099", grossCents: $(2535), note: "Ramp QGEDJPW3G3 (INV-003)" };
    expect((await upsertIncome(db, pay)).created).toBe(true);
    expect((await upsertIncome(db, pay)).created).toBe(false);
    await upsertIncome(db, { ...pay, grossCents: $(2600) }); // a corrected amount replaces it
    expect((await listIncome(db, "2026-10-01", "2026-10-31")).map((x) => x.grossCents)).toEqual([$(2600)]);
  });

  it("works out what you owe from both jobs and credits federal tax already withheld", async () => {
    const inc = (await ws(db, "inc")).id;
    const job2 = (await ws(db, "job2")).id;
    await setMonthlyIncome(db, { workspaceId: inc, month: "2026-10", grossCents: $(8496) });
    const alone = await taxOwed(db, 2026);
    expect(alone.netOwed).toBe(alone.estimate.total); // no W-2 yet, so nothing to credit
    expect(alone.federalCredit).toBe(0);

    await setMonthlyIncome(db, { workspaceId: job2, month: "2026-11", grossCents: $(12929), withheldCents: $(1992.46), federalWithheldCents: $(114.14) });
    const both = await taxOwed(db, 2026);
    expect(both.w2FederalWithheld).toBe($(114.14));
    expect(both.federalCredit).toBe($(114.14)); // the W-2 job's own federal tax is zero, so all of it is credited
    expect(both.netOwed).toBe(both.estimate.total - $(114.14));
    expect(both.netOwed).toBeGreaterThan($(2000));
    expect(both.netOwed).toBeLessThan($(2100));
    // Federal tax is only a part of what was withheld.
    await expect(setMonthlyIncome(db, { workspaceId: job2, month: "2026-11", grossCents: $(1000), withheldCents: $(10), federalWithheldCents: $(20) })).rejects.toThrow();
  });

  it("owes nothing on taxes when there is no self-employed profit", async () => {
    const job2 = (await ws(db, "job2")).id;
    await setMonthlyIncome(db, { workspaceId: job2, month: "2026-05", grossCents: $(3000), withheldCents: $(500), federalWithheldCents: $(100) });
    expect((await taxOwed(db, 2026)).netOwed).toBe(0);
  });

  it("your real flow: reset, load the year, set balances, then each month just add income", async () => {
    const inc = (await ws(db, "inc")).id;
    const job2 = (await ws(db, "job2")).id;
    const today = "2026-12-08";
    await resetMoney(db, today);

    // The importer: five Launchpad payments and eleven W-2 months, all dated on or before today.
    const payments: [string, number][] = [["2026-08-07", 200], ["2026-09-14", 815], ["2026-10-15", 2535], ["2026-11-17", 2510], ["2026-12-07", 2436]];
    for (const [date, amount] of payments) await upsertIncome(db, { workspaceId: inc, receivedOn: date, kind: "1099", grossCents: $(amount), note: `Ramp ${date}` });
    const w2: [string, number, number, number][] = [
      ["2026-01", 576, 83.68, 0], ["2026-02", 990, 143.85, 0], ["2026-03", 909, 132.09, 0], ["2026-04", 1395, 208.03, 5.33],
      ["2026-05", 1102.5, 160.19, 0], ["2026-06", 1066.5, 154.97, 0], ["2026-07", 1269, 184.39, 0], ["2026-08", 2160, 395.57, 81.83],
      ["2026-09", 837, 121.57, 0], ["2026-10", 1012.5, 147.07, 0], ["2026-11", 1611.5, 261.05, 26.98],
    ];
    for (const [month, gross, withheld, fed] of w2) await setMonthlyIncome(db, { workspaceId: job2, month, grossCents: $(gross), withheldCents: $(withheld), federalWithheldCents: $(fed) });

    // Loading the past moves no balance.
    expect(await getBalances(db, today)).toMatchObject({ taxCents: 0, regularCents: 0, spendingCents: 0 });
    const owed = await taxOwed(db, 2026);
    expect(owed.gross1099).toBe($(8496));
    expect(owed.w2Gross).toBe($(12929));
    expect(owed.w2FederalWithheld).toBe($(114.14));
    expect(owed.netOwed).toBe($(2042.87));

    // One-time: type what is in the accounts.
    await setBalance(db, "tax", $(2149.75), today);
    await setBalance(db, "regular", $(16425.18), today);
    await setBalance(db, "spending", $(730.23), today);
    const before = await getBalances(db, today);
    expect(before.taxCents - owed.remaining).toBe($(106.88)); // ahead

    // From now on: December's paycheck for the W-2 job is all you enter.
    await setMonthlyIncome(db, { workspaceId: job2, month: "2026-12", grossCents: $(1500), withheldCents: $(250), federalWithheldCents: $(20) });
    const afterPay = await getBalances(db, today);
    expect(afterPay.spendingCents).toBe(before.spendingCents + $(1250 * 0.25)); // 25% of take-home
    expect(afterPay.totalSavingsCents).toBe(before.totalSavingsCents + $(1250 * 0.75));
    expect(afterPay.taxCents).not.toBe(before.taxCents); // the W-2 pay changed the tax bill, so the tax card followed it
    const nowOwed = await taxOwed(db, 2026);
    expect(afterPay.taxCents - before.taxCents).toBe(nowOwed.netOwed - owed.netOwed);

    // Paying the IRS lowers what is left and comes out of the tax savings.
    const t0 = (await getBalances(db, today)).taxCents;
    await addTaxPayment(db, { paidOn: "2026-12-20", amountCents: $(1000), note: "IRS Q4" });
    const t1 = await getBalances(db, "2026-12-20");
    expect(t1.taxCents).toBe(t0 - $(1000));
    const after = await taxOwed(db, 2026);
    expect(after.paid).toBe($(1000));
    expect(after.remaining).toBe(nowOwed.netOwed - $(1000));
    expect(t1.taxCents - after.remaining).toBe(t0 - nowOwed.netOwed); // ahead/short is unchanged by paying
    expect((await listTaxPayments(db, 2026)).map((x) => x.amountCents)).toEqual([$(1000)]);

    // Reset clears payments too.
    await resetMoney(db, "2026-12-30");
    expect((await listTaxPayments(db, 2026)).length).toBe(0);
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
