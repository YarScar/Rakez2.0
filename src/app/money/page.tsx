import Link from "next/link";
import { MoneyCat } from "@/components/Mascot";
import { getDb } from "@/lib/db/client";
import { addDays, formatShortDate, monthBounds, monthLabel, monthOf } from "@/lib/domain/dates";
import { formatPct, formatUSD, formatUSDWhole } from "@/lib/domain/money";
import { estimatedPaymentSchedule, nextQuarterDue } from "@/lib/domain/tax";
import { DatePicker, EditableStat, MonthPicker, SubmitButton, ThemedSelect } from "@/components/client";
import { Card, Empty, PageHead, Pill, RangeBar, Stat, Toast } from "@/components/ui";
import { getBalances, listIncome, listTaxPayments, monthSummary, taxOwed, yearToDate } from "@/lib/services/money";
import { today as todayFor } from "@/lib/services/settings";
import { listWorkspaces } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import { addIncomeAction, addTaxPaymentAction, deleteIncomeAction, deleteTaxPaymentAction, saveBalanceAction, saveMonthlyIncomeAction } from "../actions";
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
  const jobOptions = workspaces.map((w) => ({ value: String(w.id), label: w.name }));
  const wsById = new Map(workspaces.map((w) => [w.id, w]));
  const nextDue = nextQuarterDue(today, year);
  const here = `/money?m=${month}`;
  const bal = await getBalances(db, today);
  const tp = await taxOwed(db, year);
  const taxGap = bal.taxCents - tp.remaining;
  const payments = await listTaxPayments(db, year);
  const taxSegs = [
    { key: "se", label: "Self-employment tax", sub: "Social Security + Medicare on your side income", cents: tp.estimate.seTax, color: "var(--lav)" },
    { key: "fed", label: "Federal income tax", sub: tp.federalCredit > 0 ? `${formatUSD(tp.estimate.federalTotal)} minus ${formatUSD(tp.federalCredit)} your W-2 job already withheld` : "on all your income together", cents: tp.federalNet, color: "var(--pink)" },
    { key: "pa", label: "Pennsylvania (3.07%)", sub: "state income tax on the side income", cents: tp.estimate.paTax, color: "var(--sky)" },
    { key: "phl", label: "Philadelphia Net Profits Tax", sub: "city tax on the side income", cents: tp.estimate.phillyNpt, color: "var(--mint)" },
  ];
  const w2OtherWithheld = Math.max(0, tp.w2Withheld - tp.w2FederalWithheld);

  const total = Math.max(1, m.earnings);
  const taxPct = Math.min(1, m.taxSetAside / total);
  const freePct = Math.max(0, Math.min(1 - taxPct, m.split.freeSavings / total));
  const spendPct = Math.max(0, 1 - taxPct - freePct);

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title={<><MoneyCat className="title-cat" />Money</>} sub={`${monthLabel(month)} · every dollar gets a job`}>
        <Link className="btn sm" href={`/money?m=${prev}`}><Sticker name="back" /><span className="sr-only">Previous</span></Link>
        <Link className="btn sm" href={`/money?m=${next}`}><Sticker name="arrow" /><span className="sr-only">Next</span></Link>
      </PageHead>

      <div className="grid cols-4" style={{ marginBottom: 24 }}>
        <Stat label="Earned" value={formatUSD(m.earnings)} hint={`${formatUSD(m.gross1099)} self-employed · ${formatUSD(m.w2Net)} W-2 take-home`} tone="pink" />
        <EditableStat label="Tax savings" field="tax" action={saveBalanceAction} back={here} totalCents={bal.taxCents} hint={`${formatUSD(tp.remaining)} still to pay for ${year} taxes · ${taxGap >= 0 ? `${formatUSD(taxGap)} ahead` : `${formatUSD(-taxGap)} short`}`} tone="peach" />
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
          <Card tone="peach" className="taxpic">
            <h2>What you owe in taxes · {year}</h2>
            {tp.gross1099 === 0 ? <Empty emoji="🧮">Record some self-employed income (or mark an invoice paid) and your tax picture shows up here.</Empty> : (
              <>
                <p className="muted tiny">
                  From the income recorded so far: <b>{formatUSD(tp.netProfit)}</b> self-employed
                  {tp.w2Gross > 0 ? <> and <b>{formatUSD(tp.w2Gross)}</b> of W-2 pay</> : null}. Both jobs count: W-2 pay lifts the tax on your side income.
                </p>
                <div className="taxpic-owed">
                  <span>{tp.paid > 0 ? "Still to pay" : "You owe about"}</span>
                  <b className="num">{formatUSD(tp.remaining)}</b>
                  <small>{formatPct(tp.effectiveRate, 1)} of your self-employed income before the withholding credit · {tp.paid > 0 ? `${formatUSD(tp.netOwed)} total, ${formatUSD(tp.paid)} already paid` : "nothing paid yet"}</small>
                </div>
                <div className="bar" style={{ height: 30 }} role="img" aria-label="How the tax splits across the four taxes">
                  <div style={{ display: "flex", height: "100%" }}>
                    {taxSegs.map((t, k) => <i key={t.key} title={t.label} style={{ width: `${tp.netOwed ? (t.cents / tp.netOwed) * 100 : 0}%`, background: t.color, borderRadius: 0, borderRight: k === taxSegs.length - 1 ? 0 : undefined }} />)}
                  </div>
                </div>
                <ul className="taxpic-list">
                  {taxSegs.map((t) => (
                    <li key={t.key}>
                      <i className="taxpic-dot" style={{ background: t.color }} aria-hidden="true" />
                      <div className="grow"><b>{t.label}</b><small>{t.sub}</small></div>
                      <span className="num">{formatUSD(t.cents)}</span>
                      <span className="tiny muted taxpic-pct">{tp.netOwed ? formatPct(t.cents / tp.netOwed) : "0%"}</span>
                    </li>
                  ))}
                </ul>

                <h3 style={{ margin: "16px 0 8px" }}>Saved so far vs. what you owe</h3>
                <RangeBar value={tp.remaining ? bal.taxCents / tp.remaining : 1} min={0} max={0} tone={taxGap >= 0 ? "mint" : "danger"} label="Tax savings versus what you owe" />
                <p className="tiny" style={{ marginTop: 6 }}>
                  You have <b>{formatUSD(bal.taxCents)}</b> in tax savings and still owe <b>{formatUSD(tp.remaining)}</b>:{" "}
                  {taxGap >= 0 ? <>you&apos;re <b>{formatUSD(taxGap)} ahead</b>.</> : <>you&apos;re <b>{formatUSD(-taxGap)} short</b>. New income tops it up automatically.</>}
                </p>

                <h3 style={{ margin: "16px 0 8px" }}>Already taken out of your W-2 pay</h3>
                <table>
                  <tbody>
                    <tr><td>Federal income tax <small className="muted">(counts toward what you owe)</small></td><td className="r num">{formatUSD(tp.w2FederalWithheld)}</td></tr>
                    <tr><td>State, local, Social Security and Medicare <small className="muted">(these cover the W-2 pay itself, so they don&apos;t reduce this bill)</small></td><td className="r num">{formatUSD(w2OtherWithheld)}</td></tr>
                  </tbody>
                </table>

                <h3 style={{ margin: "16px 0 8px" }}>Where it goes</h3>
                <table>
                  <tbody>
                    <tr><td>IRS: self-employment + federal income tax</td><td className="r num">{formatUSD(tp.estimate.seTax + tp.federalNet)}</td></tr>
                    <tr><td>Pennsylvania</td><td className="r num">{formatUSD(tp.estimate.paTax)}</td></tr>
                    <tr><td>Philadelphia</td><td className="r num">{formatUSD(tp.estimate.phillyNpt)}</td></tr>
                    <tr><th>Total</th><th className="r num">{formatUSD(tp.netOwed)}</th></tr>
                  </tbody>
                </table>
                {nextDue ? <p className="tiny muted" style={{ marginTop: 8 }}>Next federal estimated-payment date: <b>{formatShortDate(nextDue.due)}, {nextDue.due.slice(0, 4)}</b> ({nextDue.label}, covers {nextDue.covers}). {tp.paid > 0 ? `You've paid ${formatUSD(tp.paid)} so far.` : "You haven't paid any estimated tax yet, so the whole amount is still due."}</p> : null}
              </>
            )}
            <ul className="tiny muted" style={{ marginTop: 12, paddingLeft: 18 }}>
              {tp.estimate.notes.map((n) => <li key={n}>{n}</li>)}
              <li>Reimbursements (like travel) aren&apos;t income, so don&apos;t add them.</li>
            </ul>
            <p className="tiny"><b>An estimate, not tax advice.</b> A one-time chat with a CPA can lock in your exact numbers.</p>
          </Card>

          <Card tone="sky">
            <h2>Estimated payments</h2>
            <p className="tiny muted">In four equal parts each would be about <b>{formatUSD(Math.round(tp.netOwed / 4))}</b>. You&apos;ve paid <b>{formatUSD(tp.paid)}</b>, so <b>{formatUSD(tp.remaining)}</b> is still due.</p>
            <ul className="list">
              {estimatedPaymentSchedule(year).map((q) => (
                <li className="item" key={q.label}>
                  <div className="grow"><b>{q.label} · due {formatShortDate(q.due)}, {q.due.slice(0, 4)}</b><small>covers {q.covers}</small></div>
                  {nextDue?.label === q.label ? <Pill tone="pink">next up</Pill> : q.due < today ? <Pill tone="butter">date passed</Pill> : null}
                  <b className="num">{formatUSD(Math.round(tp.netOwed / 4))}</b>
                </li>
              ))}
            </ul>
            <p className="tiny muted">Earlier quarters have passed, so paying what&apos;s unpaid soon limits any late-payment charge. The IRS uses these dates for the federal part; ask a CPA how to handle quarters already past.</p>
            <h3 style={{ margin: "14px 0 8px" }}>Record a payment</h3>
            <p className="tiny muted">When you pay the IRS, Pennsylvania or Philadelphia, log it here. It lowers what&apos;s still due and comes out of your tax savings.</p>
            <form action={addTaxPaymentAction} className="form">
              <input type="hidden" name="back" value={here} />
              <div className="fields">
                <DatePicker name="paidOn" label="Date paid" defaultValue={today} required />
                <label className="field"><span>Amount $</span><input name="amount" inputMode="decimal" required placeholder="500.00" /></label>
              </div>
              <label className="field"><span>Note</span><input name="note" maxLength={200} placeholder="IRS Q4, PA, Philadelphia…" /></label>
              <div><SubmitButton className="btn pink">Record payment</SubmitButton></div>
            </form>
            {payments.length > 0 ? (
              <ul className="list" style={{ marginTop: 10 }}>
                {payments.map((p) => (
                  <li className="item" key={p.id}>
                    <div className="grow"><b>{formatShortDate(p.paidOn)}</b>{p.note ? <small>{p.note}</small> : null}</div>
                    <b className="num">{formatUSD(p.amountCents)}</b>
                    <form action={deleteTaxPaymentAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="back" value={here} /><SubmitButton className="btn sm ghost" pendingText="…"><Sticker name="bin" /><span className="sr-only">Delete</span></SubmitButton></form>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        </div>

        <div className="stack">
          <Card tone="lav">
            <h2>Monthly income</h2>
            <p className="tiny muted">Type what a job paid you for a month. Self-employed jobs are logged as sole-proprietor income, so taxes, savings and spending update from it. Saving the same month again replaces it.</p>
            <form action={saveMonthlyIncomeAction} className="form">
              <input type="hidden" name="back" value={here} />
              <div className="fields">
                <ThemedSelect name="workspaceId" label="Job" options={jobOptions} />
                <MonthPicker name="month" defaultValue={month} />
                <label className="field" style={{ gridColumn: "1 / -1" }}><span>Total earned $</span><input name="gross" inputMode="decimal" required placeholder="2636.00" /></label>
                <label className="field"><span>All taxes withheld $ (W-2)</span><input name="withheld" inputMode="decimal" placeholder="0" /></label>
                <label className="field"><span>Federal part $</span><input name="federal" inputMode="decimal" placeholder="0" /></label>
              </div>
              <div><SubmitButton className="btn pink">Save month</SubmitButton></div>
            </form>
          </Card>

          <Card tone="butter">
            <h2>Add a single payment</h2>
            <form action={addIncomeAction} className="form">
              <input type="hidden" name="back" value={here} />
              <div className="fields">
                <ThemedSelect name="workspaceId" label="From" options={jobOptions} />
                <ThemedSelect name="kind" label="Type" options={[{ value: "1099", label: "Self-employed" }, { value: "w2", label: "W-2 paycheck" }]} />
                <DatePicker name="receivedOn" label="Date received" defaultValue={today} required />
                <label className="field"><span>Gross $</span><input name="gross" inputMode="decimal" required placeholder="2636.00" /></label>
                <label className="field"><span>All taxes withheld $ (W-2)</span><input name="withheld" inputMode="decimal" placeholder="0" /></label>
                <label className="field"><span>Federal part $</span><input name="federal" inputMode="decimal" placeholder="0" /></label>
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
