import { formatHMM } from "@/lib/domain/duration";
import { formatSheetDate, monthName } from "@/lib/domain/dates";
import { formatUSD } from "@/lib/domain/money";
import type { Invoice } from "@/lib/services/invoices";
import { Sticker } from "@/components/Sticker";

/** On-screen version of the invoice, styled to match the PDF. */
export function InvoiceSheet({ inv, person, businessName, footer, terms }: { inv: Invoice; person: string; businessName: string; footer: string; terms: string }) {
  return (
    <article className="invoice-sheet">
      <h1>INVOICE</h1>
      <hr style={{ border: 0, borderTop: "2px solid #3a2c4d", margin: "14px 0" }} />
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div className="num" style={{ fontSize: ".9rem" }}>
          <div><b className="tiny">INVOICE NR</b>&nbsp;&nbsp;{inv.number}</div>
          <div style={{ paddingLeft: 86 }}>{inv.projectRef}</div>
          <div style={{ paddingLeft: 86 }}>{inv.yearRef}</div>
          <div><b className="tiny">DATE</b>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;{formatSheetDate(inv.issuedOn)}</div>
        </div>
        <div style={{ textAlign: "right" }}>
          <b style={{ letterSpacing: 1 }}>MONTH OF {monthName(inv.month).toUpperCase()}</b>
          {businessName ? <div className="muted tiny">{businessName}</div> : null}
          <div className="muted tiny">from {person}</div>
        </div>
      </div>
      <div style={{ border: "2px solid #3a2c4d", borderRadius: 16, padding: "10px 14px", margin: "22px 0", maxWidth: 300, background: "#ffd1e8", whiteSpace: "pre-line" }}>
        <b className="tiny" style={{ display: "block", color: "#6f6283" }}>BILL TO</b>
        {inv.billTo || "—"}
      </div>
      <div className="table-wrap" style={{ background: "#ffd1e8", borderColor: "#3a2c4d" }}>
        <table>
          <thead><tr><th>No.</th><th>Description</th><th className="r">Hours</th><th className="r">Price</th><th className="r">Total</th></tr></thead>
          <tbody>
            {inv.lines.map((l) => (
              <tr key={l.no}>
                <td>{l.no}</td><td>{l.description}</td>
                <td className="r num">{formatHMM(l.durationSec)}</td><td className="r num">{formatUSD(l.rateCents)}</td><td className="r num"><b>{formatUSD(l.totalCents)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tot num">
        <div><span>subtotal</span><span>{formatUSD(inv.subtotalCents)}</span></div>
        <div><span>total hours</span><span>{formatHMM(inv.totalSec)}</span></div>
        <div className="grand"><span>TOTAL AMOUNT</span><span>{formatUSD(inv.subtotalCents)}</span></div>
      </div>
      {terms ? <p className="muted tiny" style={{ marginTop: 18 }}>{terms}</p> : null}
      <p style={{ textAlign: "center", fontWeight: 800, letterSpacing: 1, marginTop: 22 }}><Sticker name="heart" /> {footer.toUpperCase()} <Sticker name="heart" /></p>
    </article>
  );
}
