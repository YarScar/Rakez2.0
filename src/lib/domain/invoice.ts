import { amountForSeconds, type Cents } from "./money";

export interface InvoiceEntry {
  /** Name as it should read on the invoice, e.g. "One Off Apparel". */
  projectLabel: string;
  /** e.g. "Development", "Testing/QA", "Misc". */
  activity: string;
  /** Optional sub-tag that splits out its own line, e.g. "Figma Facilitation". */
  tag: string | null;
  durationSec: number;
  /** Hourly rate in cents for this entry. */
  rateCents: Cents;
}

export interface InvoiceLine {
  no: number;
  description: string;
  durationSec: number;
  rateCents: Cents;
  totalCents: Cents;
}

export interface InvoiceTotals {
  subtotalCents: Cents;
  totalSec: number;
  totalCents: Cents;
}

const ACTIVITY_LABELS: Record<string, string> = {
  misc: "Miscellaneous",
  "testing/qa": "Testing/QA",
};

export function activityLabel(activity: string): string {
  return ACTIVITY_LABELS[activity.trim().toLowerCase()] ?? activity.trim();
}

export function describeLine(e: Pick<InvoiceEntry, "projectLabel" | "activity" | "tag">): string {
  const base = activityLabel(e.activity);
  return e.tag ? `${base} – ${e.tag} for ${e.projectLabel}` : `${base} for ${e.projectLabel}`;
}

/**
 * Group entries into invoice lines: one line per (project, activity, tag, rate).
 * Different rates for the same work stay on separate lines, so nothing is silently blended.
 * Lines are ordered by first appearance so the invoice follows the order work was logged.
 */
export function buildInvoiceLines(entries: InvoiceEntry[]): InvoiceLine[] {
  const groups = new Map<string, { description: string; durationSec: number; rateCents: Cents }>();
  for (const e of entries) {
    if (e.durationSec <= 0) continue;
    const description = describeLine(e);
    const key = `${description}|${e.rateCents}`;
    const g = groups.get(key);
    if (g) g.durationSec += e.durationSec;
    else groups.set(key, { description, durationSec: e.durationSec, rateCents: e.rateCents });
  }
  return [...groups.values()].map((g, i) => ({
    no: i + 1,
    description: g.description,
    durationSec: g.durationSec,
    rateCents: g.rateCents,
    totalCents: amountForSeconds(g.durationSec, g.rateCents),
  }));
}

export function invoiceTotals(lines: InvoiceLine[]): InvoiceTotals {
  const subtotalCents = lines.reduce((s, l) => s + l.totalCents, 0);
  const totalSec = lines.reduce((s, l) => s + l.durationSec, 0);
  return { subtotalCents, totalSec, totalCents: subtotalCents };
}

export interface InvoiceNumbers {
  invoiceNr: string;
  projectRef: string;
  yearRef: string;
}

export function invoiceNumbers(sequence: number, year: number): InvoiceNumbers {
  const n = String(sequence).padStart(3, "0");
  return { invoiceNr: `INV-${n}`, projectRef: `Project Inc-${n}`, yearRef: `${year}-${n}` };
}

/** Extract the highest trailing sequence number from existing invoice numbers like INV-005. */
export function nextSequence(existing: string[]): number {
  let max = 0;
  for (const nr of existing) {
    const m = /(\d+)\s*$/.exec(nr);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}
