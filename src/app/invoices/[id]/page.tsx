import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { InvoiceSheet } from "@/components/InvoiceSheet";
import { PageHead } from "@/components/ui";
import { getInvoice } from "@/lib/services/invoices";
import { getSettings } from "@/lib/services/settings";
import { Sticker } from "@/components/Sticker";

export const dynamic = "force-dynamic";

export default async function InvoicePreview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n)) notFound();
  const db = await getDb();
  const inv = await getInvoice(db, n);
  if (!inv) notFound();
  const s = await getSettings(db);
  return (
    <>
      <PageHead title={`🧾 ${inv.number}`} sub="This is how it will look in the PDF.">
        <Link className="btn sm ghost no-print" href="/invoices"><Sticker name="back" /> Back</Link>
        <a className="btn sm pink no-print" href={`/api/invoices/${inv.id}/pdf`}><Sticker name="download" /> Download PDF</a>
      </PageHead>
      <InvoiceSheet inv={inv} person={s.personName} businessName={s.businessName} footer={s.invoiceFooter} terms={s.paymentTerms} />
    </>
  );
}
