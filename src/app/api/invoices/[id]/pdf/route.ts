import { getDb } from "@/lib/db/client";
import { renderInvoicePdf } from "@/lib/pdf/invoicePdf";
import { getInvoice } from "@/lib/services/invoices";
import { getSettings } from "@/lib/services/settings";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const inv = await getInvoice(db, n);
  if (!inv) return new Response("Not found", { status: 404 });
  const s = await getSettings(db);
  const bytes = await renderInvoicePdf(inv, { businessName: s.businessName, paymentTerms: s.paymentTerms, footer: s.invoiceFooter, person: s.personName });
  const safeName = inv.number.replace(/[^A-Za-z0-9_-]/g, "");
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeName}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
