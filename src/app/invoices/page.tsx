import Link from "next/link";
import { getDb } from "@/lib/db/client";
import { addDays, monthLabel, monthOf } from "@/lib/domain/dates";
import { formatHMM } from "@/lib/domain/duration";
import { formatUSD } from "@/lib/domain/money";
import { SubmitButton } from "@/components/client";
import { Card, Empty, PageHead, Pill, Toast } from "@/components/ui";
import { listInvoices } from "@/lib/services/invoices";
import { getSettings, today as todayFor } from "@/lib/services/settings";
import { listWorkspaces } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import { createInvoiceAction, deleteInvoiceAction, markInvoicePaidAction, markInvoiceSentAction } from "../actions";
import { Sticker } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invoices" };

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const settings = await getSettings(db);
  const today = await todayFor(db);
  const inc = (await listWorkspaces(db)).find((w) => w.kind === "inc");
  const invoices = await listInvoices(db);
  const lastMonth = monthOf(addDays(`${monthOf(today)}-01`, -1));
  const months = Array.from({ length: 6 }, (_, i) => {
    let m = monthOf(today);
    for (let k = 0; k < i; k += 1) m = monthOf(addDays(`${m}-01`, -1));
    return m;
  });
  const tone = { draft: "butter", sent: "sky", paid: "mint" } as const;

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="🧾 Invoices" sub="Built from your logged hours, grouped by project and activity, rate by rate." />
      <div className="grid side-by">
        <div className="stack">
          {invoices.length === 0 ? (
            <Card><Empty emoji="🧾">No invoices yet. Make your first one on the right.</Empty></Card>
          ) : invoices.map((inv) => (
            <Card key={inv.id} tone={tone[inv.status]}>
              <div className="row between">
                <h2 style={{ margin: 0 }}>{inv.number} <Pill tone={tone[inv.status]}>{inv.status}</Pill></h2>
                <b className="num" style={{ fontSize: "1.4rem" }}>{formatUSD(inv.subtotalCents)}</b>
              </div>
              <p className="muted" style={{ margin: "6px 0 12px" }}>{monthLabel(inv.month)} · {formatHMM(inv.totalSec)} hrs · {inv.lines.length} lines · to {inv.billTo.split("\n")[0] || "—"}{inv.paidOn ? ` · paid ${inv.paidOn}` : ""}</p>
              <div className="row">
                <Link className="btn sm sky" href={`/invoices/${inv.id}`}><Sticker name="eyes" /> Preview</Link>
                <a className="btn sm pink" href={`/api/invoices/${inv.id}/pdf`}><Sticker name="download" /> PDF</a>
                {inv.status === "draft" && (
                  <>
                    <form action={markInvoiceSentAction}><input type="hidden" name="id" value={inv.id} /><SubmitButton className="btn sm" pendingText="…">Mark sent</SubmitButton></form>
                    <form action={deleteInvoiceAction}><input type="hidden" name="id" value={inv.id} /><SubmitButton className="btn sm ghost" pendingText="…">Delete draft</SubmitButton></form>
                  </>
                )}
                {inv.status !== "paid" && (
                  <form action={markInvoicePaidAction} className="row">
                    <input type="hidden" name="id" value={inv.id} />
                    <input type="date" name="paidOn" defaultValue={today} aria-label="Paid on" style={{ width: 150, padding: "3px 8px" }} />
                    <SubmitButton className="btn sm mint" pendingText="…">Mark paid</SubmitButton>
                  </form>
                )}
              </div>
            </Card>
          ))}
        </div>

        <Card tone="pink">
          <h2>New / refresh invoice</h2>
          <p className="muted tiny">Pick a month. If a draft already exists, it refreshes with any new hours and keeps its number.</p>
          {inc ? (
            <form action={createInvoiceAction} className="form">
              <input type="hidden" name="workspaceId" value={inc.id} />
              <label className="field"><span>Month</span>
                <select name="month" defaultValue={lastMonth}>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
              </label>
              <label className="field"><span>Bill to</span><textarea name="billTo" rows={3} defaultValue={settings.billTo} /></label>
              <div><SubmitButton className="btn pink">Build invoice</SubmitButton></div>
            </form>
          ) : <p>No Inc workspace found.</p>}
          <p className="muted tiny" style={{ marginTop: 12 }}>Marking an invoice <b>paid</b> records it as self-employed income, which feeds your tax set-aside.</p>
        </Card>
      </div>
    </>
  );
}
