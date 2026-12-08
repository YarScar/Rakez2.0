import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import { isIsoDate, monthBounds } from "@/lib/domain/dates";
import { computeSplit, type SplitResult } from "@/lib/domain/split";
import { annualize, estimateSelfEmploymentTax, taxConfigForYear, type TaxEstimate } from "@/lib/domain/tax";
import { getSettings, updateSettings } from "./settings";

const isoDate = z.string().refine(isIsoDate, "Use a valid date");

/* ----------------------------- income ----------------------------- */

export interface Income {
  id: number;
  workspaceId: number;
  receivedOn: string;
  kind: "1099" | "w2";
  grossCents: number;
  withheldCents: number;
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
    note: z.string().trim().max(200).default(""),
  })
  .refine((v) => v.withheldCents <= v.grossCents, { message: "Withholding cannot exceed gross pay", path: ["withheldCents"] });

export async function addIncome(db: DB, input: unknown): Promise<Income> {
  const i = incomeSchema.parse(input);
  const info = await db
    .prepare("INSERT INTO incomes (workspace_id, received_on, kind, gross_cents, withheld_cents, note, created_at) VALUES (?,?,?,?,?,?,?)")
    .run(i.workspaceId, i.receivedOn, i.kind, i.grossCents, i.withheldCents, i.note, nowIso());
  return toIncome((await db.prepare("SELECT * FROM incomes WHERE id = ?").get(Number(info.lastInsertRowid))) as IncomeRow);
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

export interface SavingsSplit {
  /** Change in the savings total the user typed (positive = added). */
  delta: number;
  toTax: number;
  toSavings: number;
}

/**
 * The user set the Savings card to a new total. Savings count taxes first, so the change is split:
 * the tax set-aside share goes to the tax balance and the rest stays in savings.
 */
export async function setSavingsTotal(db: DB, input: { newTotalCents: number; trackedCents: number; today: string }): Promise<SavingsSplit> {
  const s = await getSettings(db);
  const ytd = await yearToDate(db, Number(input.today.slice(0, 4)), input.today);
  const oldTotal = Math.max(0, input.trackedCents + s.balanceSavingsCents);
  const delta = Math.round(input.newTotalCents) - oldTotal;
  const toTax = Math.round(delta * ytd.setAsideRate);
  await updateSettings(db, {
    balanceSavingsCents: s.balanceSavingsCents + delta - toTax,
    balanceTaxCents: s.balanceTaxCents + toTax,
  });
  return { delta, toTax, toSavings: delta - toTax };
}
