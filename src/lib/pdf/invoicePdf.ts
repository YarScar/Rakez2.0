import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatHMM } from "@/lib/domain/duration";
import { formatSheetDate, monthName } from "@/lib/domain/dates";
import type { Invoice } from "@/lib/services/invoices";
import { formatUSD } from "@/lib/domain/money";

export interface InvoicePdfOptions {
  businessName: string;
  paymentTerms: string;
  footer: string;
  person: string;
}

const PAGE = { w: 612, h: 792 };
const M = 48; // margin
const INK = rgb(0.227, 0.173, 0.302);
const SOFT = rgb(0.435, 0.384, 0.514);
const CREAM = rgb(1, 0.969, 0.933);
const PAPER = rgb(1, 0.992, 0.973);
const PINK = rgb(1, 0.702, 0.82);
const BUTTER = rgb(1, 0.898, 0.604);
const MINT = rgb(0.706, 0.91, 0.827);
const SKY = rgb(0.722, 0.878, 0.984);

/** Standard PDF fonts only cover WinAnsi: keep what they can draw, swap the rest. */
export function pdfSafe(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7E -ÿ–—•]/gu, "?");
}

function roundedRect(page: PDFPage, x: number, yTop: number, w: number, h: number, r: number, fill: ReturnType<typeof rgb>, border = true) {
  const path = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
  page.drawSvgPath(path, { x, y: yTop, color: fill, borderColor: INK, borderWidth: border ? 1.5 : 0 });
}

function heart(page: PDFPage, cx: number, cy: number, size: number, color = PINK) {
  const s = size / 20;
  page.drawSvgPath("M 0 6 C -10 -4 -2 -12 0 -5 C 2 -12 10 -4 0 6 Z", { x: cx, y: cy, scale: s, color, borderColor: INK, borderWidth: 1.2 });
}

function flower(page: PDFPage, cx: number, cy: number, r: number) {
  for (let i = 0; i < 5; i += 1) {
    const a = (i * 2 * Math.PI) / 5;
    page.drawCircle({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, size: r * 0.8, color: PINK, borderColor: INK, borderWidth: 1.2 });
  }
  page.drawCircle({ x: cx, y: cy, size: r * 0.7, color: BUTTER, borderColor: INK, borderWidth: 1.2 });
}

function spaced(page: PDFPage, text: string, x: number, y: number, size: number, font: PDFFont, spacing: number) {
  let cx = x;
  for (const ch of text) {
    page.drawText(ch, { x: cx, y, size, font, color: INK });
    cx += font.widthOfTextAtSize(ch, size) + spacing;
  }
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) line = next;
      else {
        if (line) out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

function backdrop(page: PDFPage) {
  page.drawRectangle({ x: 0, y: 0, width: PAGE.w, height: PAGE.h, color: CREAM });
  page.drawCircle({ x: PAGE.w - 10, y: PAGE.h - 20, size: 110, color: BUTTER, opacity: 0.55 });
  page.drawCircle({ x: 20, y: 10, size: 90, color: SKY, opacity: 0.45 });
}

export async function renderInvoicePdf(inv: Invoice, opts: InvoicePdfOptions): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Invoice ${inv.number}`);
  pdf.setProducer("Nook");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page = pdf.addPage([PAGE.w, PAGE.h]);
  backdrop(page);

  // Title
  spaced(page, "INVOICE", M, PAGE.h - 92, 40, bold, 7);
  flower(page, PAGE.w - M - 28, PAGE.h - 74, 9);
  page.drawLine({ start: { x: M, y: PAGE.h - 108 }, end: { x: PAGE.w - M, y: PAGE.h - 108 }, thickness: 1.5, color: INK });

  // Meta
  let y = PAGE.h - 134;
  const meta: [string, string][] = [
    ["INVOICE NR", `${inv.number}`],
    ["", inv.projectRef],
    ["", inv.yearRef],
    ["DATE", formatSheetDate(inv.issuedOn)],
  ];
  for (const [k, v] of meta) {
    if (k) page.drawText(pdfSafe(k), { x: M, y, size: 8, font: bold, color: SOFT });
    page.drawText(pdfSafe(v), { x: M + 84, y, size: 10.5, font: regular, color: INK });
    y -= 17;
  }
  const monthText = `MONTH OF ${monthName(inv.month).toUpperCase()}`;
  page.drawText(monthText, { x: PAGE.w - M - bold.widthOfTextAtSize(monthText, 12), y: PAGE.h - 134, size: 12, font: bold, color: INK });
  if (opts.businessName) {
    const t = pdfSafe(opts.businessName);
    page.drawText(t, { x: PAGE.w - M - regular.widthOfTextAtSize(t, 10), y: PAGE.h - 152, size: 10, font: regular, color: SOFT });
  }
  page.drawText(pdfSafe(`from ${opts.person}`), { x: PAGE.w - M - regular.widthOfTextAtSize(pdfSafe(`from ${opts.person}`), 10), y: PAGE.h - 168, size: 10, font: regular, color: SOFT });

  // Bill to
  y = PAGE.h - 236;
  roundedRect(page, M, y + 70, 250, 70, 14, PAPER);
  page.drawText("BILL TO", { x: M + 14, y: y + 50, size: 8, font: bold, color: SOFT });
  wrap(pdfSafe(inv.billTo || "-"), regular, 11, 220).slice(0, 3).forEach((l, i) => page.drawText(l, { x: M + 14, y: y + 34 - i * 14, size: 11, font: regular, color: INK }));
  heart(page, PAGE.w - M - 70, y + 38, 34, PINK);
  heart(page, PAGE.w - M - 30, y + 20, 22, MINT);

  // Table
  const cols = { no: M + 10, desc: M + 44, hours: PAGE.w - M - 190, price: PAGE.w - M - 120, total: PAGE.w - M - 10 };
  const header = (p: PDFPage, top: number) => {
    roundedRect(p, M, top + 22, PAGE.w - 2 * M, 24, 10, PINK);
    p.drawText("NO.", { x: cols.no, y: top + 8, size: 8.5, font: bold, color: INK });
    p.drawText("DESCRIPTION", { x: cols.desc, y: top + 8, size: 8.5, font: bold, color: INK });
    p.drawText("HOURS", { x: cols.hours, y: top + 8, size: 8.5, font: bold, color: INK });
    p.drawText("PRICE", { x: cols.price, y: top + 8, size: 8.5, font: bold, color: INK });
    const t = "TOTAL";
    p.drawText(t, { x: cols.total - bold.widthOfTextAtSize(t, 8.5), y: top + 8, size: 8.5, font: bold, color: INK });
  };

  y = PAGE.h - 290;
  header(page, y);
  y -= 14;

  for (const line of inv.lines) {
    const descLines = wrap(pdfSafe(line.description), regular, 10, cols.hours - cols.desc - 12);
    const rowH = Math.max(26, descLines.length * 13 + 12);
    if (y - rowH < 150) {
      page = pdf.addPage([PAGE.w, PAGE.h]);
      backdrop(page);
      y = PAGE.h - 80;
      header(page, y);
      y -= 14;
    }
    page.drawText(String(line.no), { x: cols.no + 4, y: y - 17, size: 10, font: regular, color: SOFT });
    descLines.forEach((l, i) => page.drawText(l, { x: cols.desc, y: y - 17 - i * 13, size: 10, font: regular, color: INK }));
    page.drawText(formatHMM(line.durationSec), { x: cols.hours, y: y - 17, size: 10, font: regular, color: INK });
    page.drawText(pdfSafe(formatUSD(line.rateCents)), { x: cols.price, y: y - 17, size: 10, font: regular, color: INK });
    const tot = pdfSafe(formatUSD(line.totalCents));
    page.drawText(tot, { x: cols.total - bold.widthOfTextAtSize(tot, 10), y: y - 17, size: 10, font: bold, color: INK });
    y -= rowH;
    page.drawLine({ start: { x: M + 8, y }, end: { x: PAGE.w - M - 8, y }, thickness: 0.8, color: SOFT, dashArray: [3, 3] });
  }

  // Totals
  if (y < 190) {
    page = pdf.addPage([PAGE.w, PAGE.h]);
    backdrop(page);
    y = PAGE.h - 100;
  }
  y -= 26;
  const label = (t: string, v: string, yy: number, big = false) => {
    const f = big ? bold : regular;
    const s = big ? 14 : 10.5;
    page.drawText(t, { x: PAGE.w - M - 250, y: yy, size: s, font: f, color: INK });
    const vv = pdfSafe(v);
    page.drawText(vv, { x: PAGE.w - M - 10 - f.widthOfTextAtSize(vv, s), y: yy, size: s, font: f, color: INK });
  };
  label("subtotal", formatUSD(inv.subtotalCents), y);
  label("total hours", formatHMM(inv.totalSec), y - 18);
  roundedRect(page, PAGE.w - M - 262, y - 34, 262, 38, 14, BUTTER);
  label("TOTAL AMOUNT", formatUSD(inv.subtotalCents), y - 58, true);

  // Payment terms + thank you
  let fy = 110;
  if (opts.paymentTerms) {
    wrap(pdfSafe(opts.paymentTerms), regular, 9.5, PAGE.w - 2 * M - 40).slice(0, 3).forEach((l) => {
      page.drawText(l, { x: M, y: fy, size: 9.5, font: regular, color: SOFT });
      fy -= 13;
    });
  }
  const thanks = pdfSafe((opts.footer || "Thank you for your business!").toUpperCase());
  const tw = bold.widthOfTextAtSize(thanks, 10);
  page.drawText(thanks, { x: (PAGE.w - tw) / 2, y: 52, size: 10, font: bold, color: INK });
  heart(page, (PAGE.w - tw) / 2 - 22, 56, 16, PINK);
  heart(page, (PAGE.w + tw) / 2 + 22, 56, 16, PINK);

  return pdf.save();
}
