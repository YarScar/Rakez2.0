/**
 * Loads past income (monthly totals or individual payments) so the tax estimate has the whole year to work with.
 *   1. Put your figures in data/income-import.json (see data/income-import.example.json).
 *   2. npm run import:income
 * Safe to run again: each job and month is replaced, never added twice. It only touches income
 * entries, and it never changes your balances (income dated before your balances start day does
 * not move them). Reads DATABASE_URL from .env.local.
 */
import fs from "node:fs";
import { getDb } from "../src/lib/db/client";
import { setMonthlyIncome, upsertIncome } from "../src/lib/services/money";
import { getWorkspaceBySlug } from "../src/lib/services/workspaces";

interface Row {
  job: string; // workspace slug: "inc" (Launchpad Inc., sole proprietor) or "job2" (part-time W-2 job)
  /** One total for the whole month (dated the last day of the month)... */
  month?: string; // YYYY-MM
  /** ...or one real payment on the day it was paid. */
  date?: string; // YYYY-MM-DD
  note?: string; // for a dated payment: put the payment or invoice id here so re-importing never doubles it
  amount: number; // gross dollars
  withheld?: number; // W-2 jobs: all tax withheld (federal, state, local, Social Security, Medicare), dollars
  federalWithheld?: number; // W-2 jobs: the federal income tax part of `withheld`, dollars
}

async function main() {
  const file = process.argv[2] ?? "data/income-import.json";
  if (!fs.existsSync(file)) {
    console.error(`Missing ${file}. Copy data/income-import.example.json to ${file} and fill it in.`);
    process.exit(1);
  }
  const rows = JSON.parse(fs.readFileSync(file, "utf8")) as Row[];
  const db = await getDb();
  let n = 0;
  for (const r of rows) {
    const ws = await getWorkspaceBySlug(db, r.job);
    if (!ws) throw new Error(`No job with slug "${r.job}"`);
    const when = r.date ?? r.month ?? "";
    if (r.date) {
      await upsertIncome(db, {
        workspaceId: ws.id,
        receivedOn: r.date,
        kind: ws.incomeType === "w2" ? "w2" : "1099",
        grossCents: Math.round(r.amount * 100),
        withheldCents: ws.incomeType === "w2" ? Math.round((r.withheld ?? 0) * 100) : 0,
        federalWithheldCents: ws.incomeType === "w2" ? Math.round((r.federalWithheld ?? 0) * 100) : 0,
        note: r.note ?? "Imported payment",
      });
    } else if (r.month) {
      await setMonthlyIncome(db, {
        workspaceId: ws.id,
        month: r.month,
        grossCents: Math.round(r.amount * 100),
        withheldCents: Math.round((r.withheld ?? 0) * 100),
      federalWithheldCents: Math.round((r.federalWithheld ?? 0) * 100),
      });
    } else {
      throw new Error("Each row needs a month or a date");
    }
    n += 1;
    console.log(`${when.padEnd(10)}  ${ws.name.padEnd(18)} $${r.amount.toFixed(2)}${ws.incomeType === "w2" ? `  (withheld $${(r.withheld ?? 0).toFixed(2)})` : ""}`);
  }
  console.log(`Done: ${n} row(s) saved.`);
  await db.close();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
