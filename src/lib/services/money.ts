import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import { isIsoDate, monthBounds } from "@/lib/domain/dates";
import { computeSplit, type SplitResult } from "@/lib/domain/split";
import { annualize, estimateSelfEmploymentTax, taxConfigForYear, type TaxEstimate } from "@/lib/domain/tax";
import { getSettings, updateSettings } from "./settings";
import { getWorkspace } from "./workspaces";

const isoDate = z.string().refine(isIsoDate, "Use a valid date");

/* ----------------------------- income ----------------------------- */

export interface Income {
  id: number;
  workspaceId: number;
  receivedOn: string;
  kind: "1099" | "w2";
  grossCents: number;
  withheldCents: number;
  /** The part of `withheldCents` that was federal income tax. */
  federalWithheldCents: number;
  note: string;
  invoiceId: number | null;
}

type IncomeRow = {
  id: number;
  workspace_id: number;
  received_on: string;
  kind: "1099" | "w2";
  gross_cents: number;
  withheld_cents: number;
  fed_withheld_cents: number;
  note: string;
  invoice_id: number | null;
};

const toIncome = (r: IncomeRow): Income => ({
  id: r.id,
  workspaceId: r.workspace_id,
  receivedOn: r.received_on,
  kind: r.kind,
  grossCents: r.gross_cents,
  withheldCents: r.withheld_cents,
  federalWithheldCents: r.fed_withheld_cents,
  note: r.note,
  invoiceId: r.invoice_id,
});

export const incomeSchema = z
  .object({
    workspaceId: z.number().int().positive(),
    receivedOn: isoDate,
    kind: z.enum(["1099", "w2"]),
    grossCents: z.number().int().min(0).max(100_000_000),
    withheldCents: z.number().int().min(0).max(100_000_000).default(0),
    federalWithheldCents: z.number().int().min(0).max(100_000_000).default(0),
    note: z.string().trim().max(200).default(""),
  })
  .refine((v) => v.withheldCents <= v.grossCents, { message: "Withholding cannot exceed gross pay", path: ["withheldCents"] })
  .refine((v) => v.federalWithheldCents <= v.withheldCents, { message: "Federal tax is part of the total withheld, so it can't be more", path: ["federalWithheldCents"] });

export async function addIncome(db: DB, input: unknown): Promise<Income> {
  const i = incomeSchema.parse(input);
  const info = await db
    .prepare("INSERT INTO incomes (workspace_id, received_on, kind, gross_cents, withheld_cents, fed_withheld_cents, note, created_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(i.workspaceId, i.receivedOn, i.kind, i.grossCents, i.withheldCents, i.federalWithheldCents, i.note, nowIso());
  return toIncome((await db.prepare("SELECT * FROM incomes WHERE id = ?").get(Number(info.lastInsertRowid))) as IncomeRow);
}

export const MONTHLY_NOTE = "Monthly total";

export const monthlyIncomeSchema = z.object({
  workspaceId: z.number().int().positive(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Pick a month"),
  grossCents: z.number().int().min(0).max(100_000_000),
  withheldCents: z.number().int().min(0).max(100_000_000).default(0),
  federalWithheldCents: z.number().int().min(0).max(100_000_000).default(0),
});

/**
 * One income total per job per month, dated the last day of the month. Saving the same month again
 * replaces the earlier total instead of adding to it, and 0 removes it. The type (self-employed or
 * W-2) comes from the job, so a sole-proprietor job is always logged as 1099 income.
 */
export async function setMonthlyIncome(db: DB, input: unknown): Promise<{ income: Income | null; replaced: boolean }> {
  const i = monthlyIncomeSchema.parse(input);
  const ws = await getWorkspace(db, i.workspaceId);
  if (!ws) throw new Error("That job does not exist");
  if (ws.incomeType === "none") throw new Error("That workspace does not earn income");
  const receivedOn = monthBounds(i.month).end;
  const existing = (await db
    .prepare("SELECT * FROM incomes WHERE workspace_id = ? AND received_on = ? AND note = ?")
    .get(i.workspaceId, receivedOn, MONTHLY_NOTE)) as IncomeRow | undefined;
  if (existing) {
    if (i.grossCents === 0) {
      await deleteIncome(db, existing.id);
      return { income: null, replaced: true };
    }
    if (i.withheldCents > i.grossCents) throw new Error("Withholding cannot exceed gross pay");
    if (i.federalWithheldCents > i.withheldCents) throw new Error("Federal tax is part of the total withheld, so it can't be more");
    const w2 = ws.incomeType === "w2";
    await db
      .prepare("UPDATE incomes SET gross_cents = ?, withheld_cents = ?, fed_withheld_cents = ?, kind = ? WHERE id = ?")
      .run(i.grossCents, w2 ? i.withheldCents : 0, w2 ? i.federalWithheldCents : 0, ws.incomeType, existing.id);
    return { income: toIncome((await db.prepare("SELECT * FROM incomes WHERE id = ?").get(existing.id)) as IncomeRow), replaced: true };
  }
  if (i.grossCents === 0) return { income: null, replaced: false };
  const income = await addIncome(db, {
    workspaceId: i.workspaceId,
    receivedOn,
    kind: ws.incomeType,
    grossCents: i.grossCents,
    withheldCents: ws.incomeType === "w2" ? i.withheldCents : 0,
    federalWithheldCents: ws.incomeType === "w2" ? i.federalWithheldCents : 0,
    note: MONTHLY_NOTE,
  });
  return { income, replaced: false };
}

/**
 * Record one payment on its real date, once. A payment is identified by job + date + note (put the
 * payment or invoice id in the note), so importing the same receipt twice updates it instead of
 * adding it again.
 */
export async function upsertIncome(db: DB, input: unknown): Promise<{ income: Income; created: boolean }> {
  const i = incomeSchema.parse(input);
  const existing = (await db
    .prepare("SELECT * FROM incomes WHERE workspace_id = ? AND received_on = ? AND note = ?")
    .get(i.workspaceId, i.receivedOn, i.note)) as IncomeRow | undefined;
  if (!existing) return { income: await addIncome(db, i), created: true };
  await db
    .prepare("UPDATE incomes SET kind = ?, gross_cents = ?, withheld_cents = ?, fed_withheld_cents = ? WHERE id = ?")
    .run(i.kind, i.grossCents, i.withheldCents, i.federalWithheldCents, existing.id);
  return { income: toIncome((await db.prepare("SELECT * FROM incomes WHERE id = ?").get(existing.id)) as IncomeRow), created: false };
}

export async function listIncome(db: DB, from: string, to: string): Promise<Income[]> {
  return ((await db.prepare("SELECT * FROM incomes WHERE received_on BETWEEN ? AND ? ORDER BY received_on DESC, id DESC").all(from, to)) as IncomeRow[]).map(toIncome);
}

export async function deleteIncome(db: DB, id: number): Promise<void> {
  await db.prepare("DELETE FROM incomes WHERE id = ?").run(id);
}

/* --------------------------- transactions -------------------------- */

export const SPENDING_CATEGORIES = [
  "Food & coffee",
  "Groceries",
  "Transport",
  "Fun & outings",
  "Shopping",
  "Subscriptions",
  "Health",
  "Gifts",
  "Learning",
  "Other",
] as const;

export const BUSINESS_CATEGORIES = ["Software & tools", "Equipment", "Supplies", "Travel", "Education", "Other business"] as const;

export interface Transaction {
  id: number;
  occurredOn: string;
  amountCents: number;
  merchant: string;
  category: string;
  kind: "need" | "want" | "business";
  note: string;
  source: string;
  account: string | null;
  externalId: string | null;
}

type TxnRow = {
  id: number;
  occurred_on: string;
  amount_cents: number;
  merchant: string;
  category: string;
  kind: Transaction["kind"];
  note: string;
  source: string;
  account: string | null;
  external_id: string | null;
};

const toTxn = (r: TxnRow): Transaction => ({
  id: r.id,
  occurredOn: r.occurred_on,
  amountCents: r.amount_cents,
  merchant: r.merchant,
  category: r.category,
  kind: r.kind,
  note: r.note,
  source: r.source,
  account: r.account,
  externalId: r.external_id,
});

export const transactionSchema = z.object({
  occurredOn: isoDate,
  amountCents: z.number().int().positive("Enter an amount").max(100_000_000),
  merchant: z.string().trim().min(1, "Where was it?").max(120),
  category: z.string().trim().min(1).max(60),
  kind: z.enum(["need", "want", "business"]),
  note: z.string().trim().max(300).default(""),
  /** Where the row came from: 'manual' now; 'csv' / 'plaid' later. */
  source: z.string().trim().min(1).max(30).default("manual"),
  account: z.string().trim().max(60).nullable().default(null),
  /** Stable id from the source so re-importing the same statement cannot duplicate rows. */
  externalId: z.string().trim().min(1).max(120).nullable().default(null),
});

export class DuplicateTransactionError extends Error {}

export async function addTransaction(db: DB, input: unknown): Promise<Transaction> {
  const t = transactionSchema.parse(input);
  try {
    const info = await db
      .prepare(
        `INSERT INTO transactions (occurred_on, amount_cents, merchant, category, kind, note, source, account, external_id, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(t.occurredOn, t.amountCents, t.merchant, t.category, t.kind, t.note, t.source, t.account, t.externalId, nowIso());
    return toTxn((await db.prepare("SELECT * FROM transactions WHERE id = ?").get(Number(info.lastInsertRowid))) as TxnRow);
  } catch (e) {
    if (e instanceof Error && /UNIQUE constraint failed|duplicate key value|unique constraint/i.test(e.message)) {
      throw new DuplicateTransactionError("That transaction was already imported.");
    }
    throw e;
  }
}

export async function listTransactions(db: DB, from: string, to: string): Promise<Transaction[]> {
  return ((await db.prepare("SELECT * FROM transactions WHERE occurred_on BETWEEN ? AND ? ORDER BY occurred_on DESC, id DESC").all(from, to)) as TxnRow[]).map(toTxn);
}

export async function deleteTransaction(db: DB, id: number): Promise<void> {
  await db.prepare("DELETE FROM transactions WHERE id = ?").run(id);
}

export interface CategoryTotal {
  category: string;
  cents: number;
  count: number;
}

export async function spendingByCategory(db: DB, from: string, to: string): Promise<CategoryTotal[]> {
  return (
    (await db
      .prepare(
        `SELECT category, SUM(amount_cents) AS cents, COUNT(*) AS count FROM transactions
         WHERE kind != 'business' AND occurred_on BETWEEN ? AND ? GROUP BY category ORDER BY cents DESC`,
      )
      .all(from, to)) as { category: string; cents: number; count: number }[]
  ).map((r) => ({ category: r.category, cents: r.cents, count: r.count }));
}

async function sum(db: DB, sql: string, ...args: unknown[]): Promise<number> {
  const r = (await db.prepare(sql).get(...args)) as { v: number | null };
  return r.v ?? 0;
}

/* ------------------------------ summaries ----------------------------- */

export interface YearToDate {
  year: number;
  monthsElapsed: number;
  gross1099: number;
  businessExpenses: number;
  netProfit: number;
  w2Gross: number;
  w2Withheld: number;
  annualNetProfit: number;
  annualW2: number;
  estimate: TaxEstimate;
  /** Rate to set aside: the computed rate, but never below the user's tax floor. */
  setAsideRate: number;
  /** True when the floor, not the computed estimate, set the rate. */
  floorApplied: boolean;
}

export async function yearToDate(db: DB, year: number, today: string): Promise<YearToDate> {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const gross1099 = await sum(db, "SELECT SUM(gross_cents) AS v FROM incomes WHERE kind='1099' AND received_on BETWEEN ? AND ?", from, to);
  const w2Gross = await sum(db, "SELECT SUM(gross_cents) AS v FROM incomes WHERE kind='w2' AND received_on BETWEEN ? AND ?", from, to);
  const w2Withheld = await sum(db, "SELECT SUM(withheld_cents) AS v FROM incomes WHERE kind='w2' AND received_on BETWEEN ? AND ?", from, to);
  const businessExpenses = await sum(db, "SELECT SUM(amount_cents) AS v FROM transactions WHERE kind='business' AND occurred_on BETWEEN ? AND ?", from, to);
  const netProfit = Math.max(0, gross1099 - businessExpenses);

  const thisYear = Number(today.slice(0, 4));
  const monthsElapsed = year < thisYear ? 12 : year > thisYear ? 1 : Number(today.slice(5, 7));
  const annualNetProfit = annualize(netProfit, monthsElapsed);
  const annualW2 = annualize(w2Gross, monthsElapsed);
  const estimate = estimateSelfEmploymentTax({ netProfit: annualNetProfit, w2Wages: annualW2 }, taxConfigForYear(year));
  const { taxFloor } = await getSettings(db);
  const setAsideRate = Math.max(estimate.setAsideRate, taxFloor);
  return { year, monthsElapsed, gross1099, businessExpenses, netProfit, w2Gross, w2Withheld, annualNetProfit, annualW2, estimate, setAsideRate, floorApplied: taxFloor > estimate.setAsideRate };
}

/* --------------------------- tax payments --------------------------- */

export interface TaxPayment {
  id: number;
  paidOn: string;
  amountCents: number;
  note: string;
}

export const taxPaymentSchema = z.object({
  paidOn: isoDate,
  amountCents: z.number().int().min(1).max(1_000_000_000),
  note: z.string().trim().max(200).default(""),
});

export async function addTaxPayment(db: DB, input: unknown): Promise<TaxPayment> {
  const p = taxPaymentSchema.parse(input);
  const info = await db.prepare("INSERT INTO tax_payments (paid_on, amount_cents, note, created_at) VALUES (?,?,?,?)").run(p.paidOn, p.amountCents, p.note, nowIso());
  return { id: Number(info.lastInsertRowid), paidOn: p.paidOn, amountCents: p.amountCents, note: p.note };
}

export async function listTaxPayments(db: DB, year: number): Promise<TaxPayment[]> {
  const rows = (await db
    .prepare("SELECT id, paid_on, amount_cents, note FROM tax_payments WHERE paid_on BETWEEN ? AND ? ORDER BY paid_on DESC, id DESC")
    .all(`${year}-01-01`, `${year}-12-31`)) as { id: number; paid_on: string; amount_cents: number; note: string }[];
  return rows.map((r) => ({ id: r.id, paidOn: r.paid_on, amountCents: r.amount_cents, note: r.note }));
}

export async function deleteTaxPayment(db: DB, id: number): Promise<void> {
  await db.prepare("DELETE FROM tax_payments WHERE id = ?").run(id);
}

export interface TaxOwed {
  year: number;
  /** Income dated on or before this day is counted. */
  asOf: string;
  gross1099: number;
  businessExpenses: number;
  netProfit: number;
  w2Gross: number;
  /** All tax the W-2 jobs took out (federal, state, local, Social Security, Medicare). */
  w2Withheld: number;
  /** The federal income tax part of that, the only part that counts toward your federal bill. */
  w2FederalWithheld: number;
  estimate: TaxEstimate;
  /** Federal income tax after subtracting what the W-2 jobs already withheld. */
  federalNet: number;
  /** The federal income tax that withholding already covered. */
  federalCredit: number;
  /** What the year's self-employed income costs in tax, after that credit. */
  netOwed: number;
  /** Estimated tax payments you have made for the year. */
  paid: number;
  /** netOwed minus what you have paid (never below zero): what is still left to pay. */
  remaining: number;
  /** Tax before the credit, as a share of self-employed profit. */
  effectiveRate: number;
}

/**
 * What you owe for `year` on income recorded so far (not projected). Both jobs matter: W-2 wages
 * push the self-employed income into a higher bracket and use up Social Security room, and the
 * federal income tax your W-2 job already withheld is credited. Nothing here is paid yet.
 */
export async function taxOwed(db: DB, year: number, asOf = `${year}-12-31`): Promise<TaxOwed> {
  const from = `${year}-01-01`;
  const to = asOf > `${year}-12-31` ? `${year}-12-31` : asOf;
  const gross1099 = await sum(db, "SELECT SUM(gross_cents) AS v FROM incomes WHERE kind='1099' AND received_on BETWEEN ? AND ?", from, to);
  const w2Gross = await sum(db, "SELECT SUM(gross_cents) AS v FROM incomes WHERE kind='w2' AND received_on BETWEEN ? AND ?", from, to);
  const w2Withheld = await sum(db, "SELECT SUM(withheld_cents) AS v FROM incomes WHERE kind='w2' AND received_on BETWEEN ? AND ?", from, to);
  const w2FederalWithheld = await sum(db, "SELECT SUM(fed_withheld_cents) AS v FROM incomes WHERE kind='w2' AND received_on BETWEEN ? AND ?", from, to);
  const businessExpenses = await sum(db, "SELECT SUM(amount_cents) AS v FROM transactions WHERE kind='business' AND occurred_on BETWEEN ? AND ?", from, to);
  const netProfit = Math.max(0, gross1099 - businessExpenses);
  const estimate = estimateSelfEmploymentTax({ netProfit, w2Wages: w2Gross }, taxConfigForYear(year));
  // With no self-employed profit this app owes nothing: the W-2 job handles its own taxes.
  const federalNet = netProfit > 0 ? Math.max(0, estimate.federalTotal - w2FederalWithheld) : 0;
  const federalCredit = netProfit > 0 ? estimate.federalTotal - federalNet : 0;
  const netOwed = estimate.seTax + federalNet + estimate.paTax + estimate.phillyNpt;
  const paid = await sum(db, "SELECT SUM(amount_cents) AS v FROM tax_payments WHERE paid_on BETWEEN ? AND ?", from, to);
  const remaining = Math.max(0, netOwed - paid);
  return { year, asOf: to, gross1099, businessExpenses, netProfit, w2Gross, w2Withheld, w2FederalWithheld, estimate, federalNet, federalCredit, netOwed, paid, remaining, effectiveRate: estimate.setAsideRate };
}

export interface MonthSummary {
  month: string;
  gross1099: number;
  w2Net: number;
  earnings: number;
  businessExpenses: number;
  taxSetAside: number;
  setAsideRate: number;
  spent: number;
  split: SplitResult;
}

export async function monthSummary(db: DB, month: string, today: string): Promise<MonthSummary> {
  const { start, end } = monthBounds(month);
  const year = Number(month.slice(0, 4));
  const ytd = await yearToDate(db, year, today);
  const gross1099 = await sum(db, "SELECT SUM(gross_cents) AS v FROM incomes WHERE kind='1099' AND received_on BETWEEN ? AND ?", start, end);
  const w2Net = await sum(db, "SELECT SUM(gross_cents - withheld_cents) AS v FROM incomes WHERE kind='w2' AND received_on BETWEEN ? AND ?", start, end);
  const businessExpenses = await sum(db, "SELECT SUM(amount_cents) AS v FROM transactions WHERE kind='business' AND occurred_on BETWEEN ? AND ?", start, end);
  const spent = await sum(db, "SELECT SUM(amount_cents) AS v FROM transactions WHERE kind != 'business' AND occurred_on BETWEEN ? AND ?", start, end);
  const taxSetAside = Math.round(Math.max(0, gross1099 - businessExpenses) * ytd.setAsideRate);
  const s = await getSettings(db);
  const earnings = gross1099 + w2Net;
  const split = computeSplit({
    earnings,
    taxSetAside,
    spent,
    targets: { savingsMin: s.savingsMin, savingsMax: s.savingsMax, savingsPlan: s.savingsPlan },
  });
  return { month, gross1099, w2Net, earnings, businessExpenses, taxSetAside, setAsideRate: ytd.setAsideRate, spent, split };
}

/* ------------------------------ balances ------------------------------ */

export interface Balances {
  /** Day the starting balances were entered, or null when they have not been set up. */
  startDate: string | null;
  taxCents: number;
  /** Savings beyond taxes. */
  regularCents: number;
  /** Regular savings plus the tax money. */
  totalSavingsCents: number;
  spendingCents: number;
}

export type BalanceField = "tax" | "regular" | "spending";

/**
 * What income and spending after the start date have added to each balance. The tax balance grows by
 * however much the full tax estimate (both jobs, federal withholding credited) went up since the
 * start day, so a W-2 paycheck that pushes your side income into a higher bracket counts too.
 */
async function sinceStart(db: DB, startDate: string, today: string) {
  const s = await getSettings(db);
  const gross1099 = await sum(db, "SELECT SUM(gross_cents) AS v FROM incomes WHERE kind='1099' AND received_on > ?", startDate);
  const w2Net = await sum(db, "SELECT SUM(gross_cents - withheld_cents) AS v FROM incomes WHERE kind='w2' AND received_on > ?", startDate);
  const spent = await sum(db, "SELECT SUM(amount_cents) AS v FROM transactions WHERE kind != 'business' AND occurred_on > ?", startDate);
  const year = Number(today.slice(0, 4));
  const now = await taxOwed(db, year);
  const atStart = await taxOwed(db, year, startDate);
  const earnings = gross1099 + w2Net;
  // Paying the IRS takes money out of the tax savings; payments on or before the start day are already in the number you typed.
  const paidSince = await sum(db, "SELECT SUM(amount_cents) AS v FROM tax_payments WHERE paid_on > ?", startDate);
  const tax = now.netOwed - atStart.netOwed - paidSince;
  const savingsWhole = Math.round(earnings * s.savingsPlan); // taxes count as savings
  return { tax, regular: savingsWhole - tax, spending: earnings - savingsWhole - spent };
}

export async function getBalances(db: DB, today: string): Promise<Balances> {
  const s = await getSettings(db);
  if (!s.balanceStartDate) {
    return { startDate: null, taxCents: 0, regularCents: 0, totalSavingsCents: 0, spendingCents: 0 };
  }
  const add = await sinceStart(db, s.balanceStartDate, today);
  const taxCents = s.balanceStartTaxCents + add.tax;
  const regularCents = s.balanceStartRegularCents + add.regular;
  return {
    startDate: s.balanceStartDate,
    taxCents,
    regularCents,
    totalSavingsCents: taxCents + regularCents,
    spendingCents: s.balanceStartSpendingCents + add.spending,
  };
}

/**
 * Set one balance to exactly what the user says they have right now. Income and spending entered
 * after the start day then move it, so the starting amount is whatever makes today's number right.
 */
export async function setBalance(db: DB, field: BalanceField, cents: number, today: string): Promise<Balances> {
  let s = await getSettings(db);
  if (!s.balanceStartDate) {
    await updateSettings(db, { balanceStartDate: today });
    s = await getSettings(db);
  }
  const add = await sinceStart(db, s.balanceStartDate, today);
  const keys = { tax: "balanceStartTaxCents", regular: "balanceStartRegularCents", spending: "balanceStartSpendingCents" } as const;
  await updateSettings(db, { [keys[field]]: Math.round(cents) - add[field] });
  return getBalances(db, today);
}

/**
 * Wipe the money side back to zero: every income entry, every spending transaction and the starting
 * balances. Balances start from `today`, so income dated on or before today (past months you add to
 * feed the tax estimate) never moves them. Set the real balances by double-clicking the cards.
 * Invoices, time entries, tasks and the job hunt are untouched.
 */
export async function resetMoney(db: DB, today: string): Promise<{ incomes: number; transactions: number }> {
  return db.transaction(async () => {
    const incomes = (await db.prepare("DELETE FROM incomes").run()).changes;
    const transactions = (await db.prepare("DELETE FROM transactions").run()).changes;
    await db.prepare("DELETE FROM tax_payments").run();
    await updateSettings(db, {
      balanceStartDate: today,
      balanceStartTaxCents: 0,
      balanceStartRegularCents: 0,
      balanceStartSpendingCents: 0,
    });
    return { incomes, transactions };
  })();
}
