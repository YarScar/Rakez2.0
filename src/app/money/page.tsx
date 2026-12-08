import Link from "next/link";
import { getDb } from "@/lib/db/client";
import { addDays, formatShortDate, monthBounds, monthLabel, monthOf } from "@/lib/domain/dates";
import { formatPct, formatUSD, formatUSDWhole } from "@/lib/domain/money";
import { estimatedPaymentSchedule, nextQuarterDue } from "@/lib/domain/tax";
import { EditableStat, SubmitButton } from "@/components/client";
import { Card, Empty, PageHead, Pill, RangeBar, Stat, Toast } from "@/components/ui";
import { getBalances, listIncome, monthSummary, yearToDate } from "@/lib/services/money";
import { today as todayFor } from "@/lib/services/settings";
import { listWorkspaces } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import { addIncomeAction, deleteIncomeAction, saveBalanceAction, saveMonthlyIncomeAction } from "../actions";
import { Sticker, withIcons } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Money" };

export default async function MoneyPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const today = await todayFor(db);
  const mq = one(sp.m);
  const month = mq && /^\d{4}-(0[1-9]|1[0-2])$/.test(mq) ? mq : monthOf(today);
  const { start, end } = monthBounds(month);
  const prev = monthOf(addDays(start, -1));
  const next = monthOf(addDays(end, 1));
  const year = Number(month.slice(0, 4));

  const m = await monthSummary(db, month, today);
  const y = await yearToDate(db, year, today);
  const income = await listIncome(db, start, end);
  const workspaces = (await listWorkspaces(db)).filter((w) => w.incomeType !== "none");
  const wsById = new Map(workspaces.map((w) => [w.id, w]));
  const nextDue = nextQuarterDue(today, year);
  const e = y.estimate;
  const here = `/money?m=${month}`;
  const bal = await getBalances(db, today);

  const total = Math.max(1, m.earnings);
  const taxPct = Math.min(1, m.taxSetAside / total);
  const freePct = Math.max(0, Math.min(1 - taxPct, m.split.freeSavings / total));
  const spendPct = Math.max(0, 1 - taxPct - freePct);

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="🐷 Money" sub={`${monthLabel(month)} · every dollar gets a job`}>
        <Link className="btn sm" href={`/money?m=${prev}`}><Sticker name="back" /><span className="sr-only">Previous</span></Link>
        <Link className="btn sm" href={`/money?m=${next}`}><Sticker name="arrow" /><span className="sr-only">Next</span></Link>
      </PageHead>

      <div className="grid cols-4" style={{ marginBottom: 24 }}>
        <Stat label="Earned" value={formatUSD(m.earnings)} hint={`${formatUSD(m.gross1099)} self-employed · ${formatUSD(m.w2Net)} W-2 take-home`} tone="pink" />
        <EditableStat label="Tax savings" field="tax" action={saveBalanceAction} back={here} totalCents={bal.taxCents} hint={`${formatPct(y.setAsideRate)} of each self-employed payment goes here`} tone="peach" />
        <EditableStat label="Regular savings" field="regular" action={saveBalanceAction} back={here} totalCents={bal.regularCents} hint={`${formatUSD(bal.totalSavingsCents)} total savings, including taxes`} tone="mint" />
        <EditableStat label="Spending money" field="spending" action={saveBalanceAction} back={here} totalCents={bal.spendingCents} hint={`${formatUSD(m.spent)} spent in ${monthLabel(month)} · plan ${formatUSDWhole(m.split.spendingBudget)}/mo`} tone="butter" />
      </div>

      <Card tone="lav" style={{ marginBottom: 24 }}>
        <h2>Where this month&apos;s money goes</h2>
        {m.earnings === 0 ? <Empty emoji="🌧️">No income recorded for {monthLabel(month)} yet.</Empty> : (
          <>
            <div className="bar" style={{ height: 30 }} role="img" aria-label="Split of earnings into taxes, savings and spending">
              <div style={{ display: "flex", height: "100%" }}>
                <i style={{ width: `${taxPct * 100}%`, background: "var(--peach)", borderRadius: 0 }} />
                <i style={{ width: `${freePct * 100}%`, background: "var(--mint)", borderRadius: 0 }} />
                <i style={{ width: `${spendPct * 100}%`, background: "var(--butter)", borderRadius: 0, borderRight: 0 }} />
              </div>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <Pill tone="peach"><Sticker name="receipt" /> taxes {formatPct(taxPct)}</Pill>
              <Pill tone="mint"><Sticker name="sprout" /> savings {formatPct(freePct)}</Pill>
              <Pill tone="butter"><Sticker name="bag" /> spending {formatPct(spendPct)}</Pill>
              <span className="muted tiny">Your rule: save 70–80% (taxes count as savings), spend 20–30%.</span>
            </div>
            <h3 style={{ margin: "18px 0 8px" }}>Spending so far vs. budget</h3>
            <RangeBar value={m.split.spendingBudgetMax ? m.spent / m.split.spendingBudgetMax : 0} min={m.split.spendingBudgetMax ? m.split.spendingBudgetMin / m.split.spendingBudgetMax : 0} max={1} tone={m.split.status === "over" ? "danger" : "mint"} label="Spending versus the 20–30% budget" />
            <p className="tiny muted" style={{ marginTop: 6 }}>
              Shaded band = your 20–30% range. Right now you&apos;re keeping <b>{formatPct(m.split.actualSavingsRate)}</b> of what you earned.
              {withIcons(m.split.status === "over" ? " That's above the range, so ease off a little 🌿" : m.split.status === "under" ? " That's under the range, so you have a little room to enjoy ✨" : " Right on track 🎯")}
            </p>
          </>
        )}
      </Card>

      <div className="grid side-by">
        <div className="stack">
          <Card tone="peach">
            <h2>Tax estimate for {year}</h2>
            {y.gross1099 === 0 ? <Empty emoji="🧮">Record some self-employed income (or mark an invoice paid) and the estimate shows up here.</Empty> : (
              <>
                <p className="muted tiny">Based on {y.monthsElapsed} month{y.monthsElapsed === 1 ? "" : "s"} of income, projected to a full year: about <b>{formatUSDWhole(e.netProfit)}</b> of self-employed profit
                {y.annualW2 > 0 ? ` alongside ${formatUSDWhole(y.annualW2)} of W-2 wages` : ""}.</p>
                <div className="table-wrap" style={{ margin: "10px 0" }}>
                  <table>
                    <tbody>
                      <tr><td>Self-employment tax (Social Security + Medicare)</td><td className="r num">{formatUSDWhole(e.seTax)}</td></tr>
                      <tr><td>Federal income tax caused by this income</td><td className="r num">{formatUSDWhole(e.federalIncomeTaxAttributable)}</td></tr>
                      <tr><td>Pennsylvania (3.07%)</td><td className="r num">{formatUSDWhole(e.paTax)}</td></tr>
                      <tr><td>Philadelphia Net Profits Tax</td><td className="r num">{formatUSDWhole(e.phillyNpt)}</td></tr>
                      <tr><th>Total for the year</th><th className="r num">{formatUSDWhole(e.total)}</th></tr>
                    </tbody>
                  </table>
                </div>
                <div className="row"><Pill tone="butter">set aside ≈ {formatPct(y.setAsideRate, 1)} of each payment{y.floorApplied ? " (your minimum)" : ""}</Pill><Pill tone="sky">≈ {formatUSDWhole(e.quarterlyPayment)} per quarter</Pill></div>
              </>
            )}
            <ul className="tiny muted" style={{ marginTop: 12, paddingLeft: 18 }}>{e.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            <p className="tiny"><b>An estimate, not tax advice.</b> A one-time chat with a CPA can lock in your exact percentage.</p>
          </Card>

          <Card tone="sky">
            <h2>Estimated payments</h2>
            <ul className="list">
              {estimatedPaymentSchedule(year).map((q) => (
                <li className="item" key={q.label}>
                  <div className="grow"><b>{q.label} · due {formatShortDate(q.due)}, {q.due.slice(0, 4)}</b><small>covers {q.covers}</small></div>
                  {nextDue?.label === q.label && <Pill tone="pink">next up</Pill>}
                  <b className="num">{formatUSDWhole(e.quarterlyPayment)}</b>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="stack">
          <Card tone="lav">
            <h2>Monthly income</h2>
            <p className="tiny muted">Type what a job paid you for a month. Self-employed jobs are logged as sole-proprietor income, so taxes, savings and spending update from it. Saving the same month again replaces it.</p>
            <form action={saveMonthlyIncomeAction} className="form">
              <input type="hidden" name="back" value={here} />
              <div className="fields">
                <label className="field"><span>Job</span>
                  <select name="workspaceId">{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
                </label>
                <label className="field"><span>Month</span><input type="month" name="month" defaultValue={month} required /></label>
                <label className="field"><span>Total earned $</span><input name="gross" inputMode="decimal" required placeholder="2636.00" /></label>
                <label className="field"><span>Withheld $ (W-2 jobs only)</span><input name="withheld" inputMode="decimal" placeholder="0" /></label>
              </div>
              <div><SubmitButton className="btn pink">Save month</SubmitButton></div>
            </form>
          </Card>

          <Card tone="butter">
            <h2>Add a single payment</h2>
            <form action={addIncomeAction} className="form">
              <input type="hidden" name="back" value={here} />
              <div className="fields">
                <label className="field"><span>From</span>
                  <select name="workspaceId">{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
                </label>
                <label className="field"><span>Type</span>
                  <select name="kind"><option value="1099">Self-employed (1099)</option><option value="w2">W-2 paycheck</option></select>
                </label>
                <label className="field"><span>Date received</span><input type="date" name="receivedOn" defaultValue={today} required /></label>
                <label className="field"><span>Gross $</span><input name="gross" inputMode="decimal" required placeholder="2636.00" /></label>
                <label className="field"><span>Withheld $ (W-2)</span><input name="withheld" inputMode="decimal" placeholder="0" /></label>
              </div>
              <label className="field"><span>Note</span><input name="note" maxLength={200} /></label>
              <div><SubmitButton className="btn pink">Add</SubmitButton></div>
            </form>
          </Card>

          <Card tone="mint">
            <h2>Income in {monthLabel(month)}</h2>
            {income.length === 0 ? <p className="muted">None yet.</p> : (
              <ul className="list">
                {income.map((i) => (
                  <li className="item" key={i.id}>
                    <div className="grow"><b>{wsById.get(i.workspaceId)?.name ?? "Income"}</b><small>{formatShortDate(i.receivedOn)} · {i.kind === "w2" ? `W-2, ${formatUSD(i.withheldCents)} withheld` : "self-employed"}{i.note ? ` · ${i.note}` : ""}</small></div>
                    <b className="num">{formatUSD(i.grossCents)}</b>
                    <form action={deleteIncomeAction}><input type="hidden" name="id" value={i.id} /><input type="hidden" name="back" value={here} /><SubmitButton className="btn sm ghost" pendingText="…"><Sticker name="bin" /><span className="sr-only">Delete</span></SubmitButton></form>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
