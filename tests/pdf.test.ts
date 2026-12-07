import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { pdfSafe, renderInvoicePdf } from "@/lib/pdf/invoicePdf";
import type { Invoice } from "@/lib/services/invoices";
import { buildInvoiceLines, invoiceTotals } from "@/lib/domain/invoice";

const H = 3600;
function invoice(lineCount = 5): Invoice {
  const lines = buildInvoiceLines(
    Array.from({ length: lineCount }, (_, i) => ({ projectLabel: `Project ${i} 🚀`, activity: "Development", tag: i % 2 ? "Special – tag" : null, durationSec: (i + 1) * H, rateCents: 2000 })),
  );
  const t = invoiceTotals(lines);
  return {
    id: 1,
    workspaceId: 1,
    number: "INV-005",
    projectRef: "Project Inc-005",
    yearRef: "2026-005",
    month: "2026-11",
    issuedOn: "2026-11-30",
    billTo: "Building21\n123 Market St “Suite” 4\nPhiladelphia, PA",
    status: "draft",
    lines,
    subtotalCents: t.subtotalCents,
    totalSec: t.totalSec,
    paidOn: null,
  };
}
const opts = { businessName: "Yara’s Studio", paymentTerms: "Payment due within 15 days. Thank you!", footer: "Thank you for your business!", person: "Yara" };

describe("invoice pdf", () => {
  it("renders a valid one-page PDF", async () => {
    const bytes = await renderInvoicePdf(invoice(), opts);
    expect(Buffer.from(bytes.slice(0, 5)).toString()).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe("Invoice INV-005");
  });

  it("flows onto extra pages for long invoices", async () => {
    const doc = await PDFDocument.load(await renderInvoicePdf(invoice(40), opts));
    expect(doc.getPageCount()).toBeGreaterThan(1);
  });

  it("survives emoji and odd characters in user text", async () => {
    const inv = invoice(1);
    inv.billTo = "Zoë’s Café 🍰 – “quoted”";
    await expect(renderInvoicePdf(inv, { ...opts, businessName: "🚀 Co", footer: "Danke 💖" })).resolves.toBeInstanceOf(Uint8Array);
  });

  it("makes text safe for the standard fonts", () => {
    expect(pdfSafe("it’s “fine” … 🍰")).toBe('it\'s "fine" ... ?');
    expect(pdfSafe("Zoë – café")).toBe("Zoë – café");
  });
});
