import Link from "next/link";
import { getDb } from "@/lib/db/client";
import { addDays, formatShortDate, monthBounds, monthLabel, monthOf } from "@/lib/domain/dates";
import { formatPct, formatUSD } from "@/lib/domain/money";
import { SubmitButton } from "@/components/client";
import { Card, Empty, PageHead, Pill, RangeBar, Toast } from "@/components/ui";
import { BUSINESS_CATEGORIES, SPENDING_CATEGORIES, listTransactions, monthSummary, spendingByCategory } from "@/lib/services/money";
import { today as todayFor } from "@/lib/services/settings";
import { one, type Search } from "@/lib/web";
import { addTransactionAction, deleteTransactionAction } from "../actions";
import { Sticker } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Spending" };

export default async function SpendingPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const today = await todayFor(db);
  const mq = one(sp.m);
  const month = mq && /^\d{4}-(0[1-9]|1[0-2])$/.test(mq) ? mq : monthOf(today);
  const { start, end } = monthBounds(month);
  const prev = monthOf(addDays(start, -1));
  const next = monthOf(addDays(end, 1));
  const here = `/spending?m=${month}`;

  const txns = await listTransactions(db, start, end);
  const cats = await spendingByCategory(db, start, end);
  const m = await monthSummary(db, month, today);
  const personal = txns.filter((t) => t.kind !== "business");
  const wants = personal.filter((t) => t.kind === "want").reduce((s, t) => s + t.amountCents, 0);
  const needs = personal.filter((t) => t.kind === "need").reduce((s, t) => s + t.amountCents, 0);
  const biz = txns.filter((t) => t.kind === "business").reduce((s, t) => s + t.amountCents, 0);
  const topCat = cats[0]?.cents ?? 1;

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="🛍️ Spending" sub={`${monthLabel(month)} · where it actually went`}>
        <Link className="btn sm" href={`/spending?m=${prev}`}><Sticker name="back" /><span className="sr-only">Previous</span></Link>
        <Link className="btn sm" href={`/spending?m=${next}`}><Sticker name="arrow" /><span className="sr-only">Next</span></Link>
      </PageHead>

      <Card tone="butter" style={{ marginBottom: 24 }}>
        <div className="row between"><h2 style={{ margin: 0 }}>{formatUSD(m.spent)} spent</h2>
          <span className="muted">budget {formatUSD(m.split.spendingBudgetMin)} – {formatUSD(m.split.spendingBudgetMax)} (20–30% of {formatUSD(m.earnings)})</span></div>
        <div style={{ margin: "10px 0" }}>
          <RangeBar value={m.split.spendingBudgetMax ? m.spent / m.split.spendingBudgetMax : m.spent > 0 ? 1 : 0} min={m.split.spendingBudgetMax ? m.split.spendingBudgetMin / m.split.spendingBudgetMax : 0} max={1} tone={m.split.status === "over" ? "danger" : "mint"} label="Spending versus budget" />
        </div>
        <div className="row"><Pill tone="pink">wants {formatUSD(wants)}</Pill><Pill tone="sky">needs {formatUSD(needs)}</Pill><Pill tone="lav">business (tax-deductible) {formatUSD(biz)}</Pill>
          {m.earnings > 0 && <Pill tone="mint">saving {formatPct(m.split.actualSavingsRate)} so far</Pill>}</div>
      </Card>

      <div className="grid side-by">
        <div className="stack">
          <Card tone="pink">
            <h2>Log a purchase</h2>
            <form action={addTransactionAction} className="form">
              <input type="hidden" name="back" value={here} />
              <div className="fields">
                <label className="field"><span>Date</span><input type="date" name="occurredOn" defaultValue={today} required /></label>
                <label className="field"><span>Amount $</span><input name="amount" inputMode="decimal" required placeholder="12.50" /></label>
                <label className="field"><span>Where?</span><input name="merchant" required maxLength={120} /></label>
                <label className="field"><span>Category</span><input name="category" list="cats" required defaultValue="Food & coffee" /></label>
                <label className="field"><span>Kind</span>
                  <select name="kind" defaultValue="want"><option value="want">Want</option><option value="need">Need</option><option value="business">Business expense</option></select>
                </label>
              </div>
              <label className="field"><span>Note</span><input name="note" maxLength={300} /></label>
              <datalist id="cats">{[...SPENDING_CATEGORIES, ...BUSINESS_CATEGORIES].map((c) => <option key={c} value={c} />)}</datalist>
              <div><SubmitButton className="btn pink">Save</SubmitButton></div>
              <p className="tiny muted">Business expenses lower your taxable profit, so they don&apos;t count against your 20–30%.</p>
            </form>
          </Card>

          <Card>
            <h2>Everything this month</h2>
            {txns.length === 0 ? <Empty emoji="🛒">Nothing logged yet.</Empty> : (
              <ul className="list">
                {txns.map((t) => (
                  <li className="item" key={t.id}>
                    <div className="grow"><b>{t.merchant}</b><small>{formatShortDate(t.occurredOn)} · {t.category}{t.note ? ` · ${t.note}` : ""}</small></div>
                    <Pill tone={t.kind === "want" ? "pink" : t.kind === "need" ? "sky" : "lav"}>{t.kind}</Pill>
                    <b className="num">{formatUSD(t.amountCents)}</b>
                    <form action={deleteTransactionAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="back" value={here} /><SubmitButton className="btn sm ghost" pendingText="…"><Sticker name="bin" /><span className="sr-only">Delete</span></SubmitButton></form>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card tone="mint">
          <h2>By category</h2>
          {cats.length === 0 ? <p className="muted">Nothing to chart yet.</p> : (
            <div className="stack">
              {cats.map((c) => (
                <div key={c.category}>
                  <div className="row between"><b>{c.category}</b><span className="num">{formatUSD(c.cents)}</span></div>
                  <div className="bar"><i data-tone="pink" style={{ width: `${(c.cents / topCat) * 100}%` }} /></div>
                  <small>{c.count} purchase{c.count === 1 ? "" : "s"} · {formatPct(m.spent ? c.cents / m.spent : 0)} of spending</small>
                </div>
              ))}
            </div>
          )}
          <p className="tiny muted" style={{ marginTop: 14 }}>Later you&apos;ll be able to import a bank CSV or connect your bank. Rows already have a source and an id, so nothing will duplicate.</p>
        </Card>
      </div>
    </>
  );
}
