/**
 * Loads past monthly income so the tax estimate has the whole year to work with.
 *   1. Put your figures in data/income-import.json (see data/income-import.example.json).
 *   2. npm run import:income
 * Safe to run again: each job and month is replaced, never added twice. It only touches income
 * entries, and it never changes your balances (income dated before your balances start day does
 * not move them). Reads DATABASE_URL from .env.local.
 */
import fs from "node:fs";
import { getDb } from "../src/lib/db/client";
import { setMonthlyIncome } from "../src/lib/services/money";
import { getWorkspaceBySlug } from "../src/lib/services/workspaces";

interface Row {
  job: string; // workspace slug: "inc" (Launchpad Inc., sole proprietor) or "job2" (part-time W-2 job)
  month: string; // YYYY-MM
  amount: number; // gross dollars for the month
  withheld?: number; // W-2 jobs: tax withheld, dollars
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
    await setMonthlyIncome(db, {
      workspaceId: ws.id,
      month: r.month,
      grossCents: Math.round(r.amount * 100),
      withheldCents: Math.round((r.withheld ?? 0) * 100),
    });
    n += 1;
    console.log(`${r.month}  ${ws.name.padEnd(18)} $${r.amount.toFixed(2)}${ws.incomeType === "w2" ? `  (withheld $${(r.withheld ?? 0).toFixed(2)})` : ""}`);
  }
  console.log(`Done: ${n} month(s) saved.`);
  await db.close();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
