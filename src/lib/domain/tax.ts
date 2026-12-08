import type { Cents } from "./money";

/**
 * Self-employment / income tax ESTIMATOR for a single filer, Philadelphia resident.
 * This is a planning tool, not tax advice. Every number below lives in TaxYearConfig so it
 * can be checked against IRS / PA / Philadelphia publications and a CPA's advice.
 */

export interface Bracket {
  /** Upper bound of the bracket in cents (Infinity for the top bracket). */
  upTo: Cents;
  rate: number;
}

export interface TaxYearConfig {
  year: number;
  standardDeductionSingle: Cents;
  bracketsSingle: Bracket[];
  socialSecurityRate: number;
  socialSecurityWageBase: Cents;
  medicareRate: number;
  /** Share of net profit subject to SE tax (0.9235). */
  seFactor: number;
  /** Section 199A qualified business income deduction rate. */
  qbiRate: number;
  paRate: number;
  /** Philadelphia Net Profits Tax, resident rate. */
  phillyNptRate: number;
  /** Plain-language caveats shown next to the estimate in the UI. */
  notes: string[];
}

const d = (n: number): Cents => Math.round(n * 100);

export const TAX_2026: TaxYearConfig = {
  year: 2026,
  standardDeductionSingle: d(16_100),
  bracketsSingle: [
    { upTo: d(12_400), rate: 0.1 },
    { upTo: d(50_400), rate: 0.12 },
    { upTo: d(105_700), rate: 0.22 },
    { upTo: d(201_775), rate: 0.24 },
    { upTo: d(256_225), rate: 0.32 },
    { upTo: d(640_600), rate: 0.35 },
    { upTo: Number.POSITIVE_INFINITY, rate: 0.37 },
  ],
  socialSecurityRate: 0.124,
  socialSecurityWageBase: d(184_500),
  medicareRate: 0.029,
  seFactor: 0.9235,
  qbiRate: 0.2,
  paRate: 0.0307,
  phillyNptRate: 0.0374,
  notes: [
    "Estimate for a single filer with no dependents, Philadelphia resident.",
    "Federal figures use 2026 single-filer brackets and standard deduction; confirm against IRS publications.",
    "Philadelphia Net Profits Tax rate changes each July; confirm the current resident rate.",
    "Philadelphia BIRT (business income & receipts tax) is not included; small businesses are often exempt, ask a CPA.",
    "Your W-2 job already withholds its own taxes. This estimate covers only the extra tax your self-employed income causes.",
  ],
};

export function taxConfigForYear(year: number): TaxYearConfig {
  // Only 2026 is modelled. For other years we reuse the closest config and say so in the notes.
  if (year === TAX_2026.year) return TAX_2026;
  return { ...TAX_2026, year, notes: [`Using ${TAX_2026.year} parameters as an approximation for ${year}.`, ...TAX_2026.notes] };
}

export function bracketTax(taxableIncome: Cents, brackets: Bracket[]): Cents {
  let remaining = Math.max(0, taxableIncome);
  let previous = 0;
  let tax = 0;
  for (const b of brackets) {
    if (remaining <= 0) break;
    const span = Math.min(remaining, b.upTo - previous);
    tax += span * b.rate;
    remaining -= span;
    previous = b.upTo;
  }
  return Math.round(tax);
}

export interface SelfEmploymentInput {
  /** Net 1099 profit for the year (gross receipts minus deductible business expenses), cents. */
  netProfit: Cents;
  /** Gross W-2 wages for the year, cents (affects brackets and the Social Security wage base). */
  w2Wages: Cents;
}

export interface TaxEstimate {
  year: number;
  netProfit: Cents;
  seTax: Cents;
  federalIncomeTaxAttributable: Cents;
  /** Federal income tax on everything (W-2 wages plus this income), before any withholding. */
  federalTotal: Cents;
  paTax: Cents;
  phillyNpt: Cents;
  total: Cents;
  /** total / netProfit, 0 when there is no profit. */
  setAsideRate: number;
  quarterlyPayment: Cents;
  notes: string[];
}

function federalIncomeTax(cfg: TaxYearConfig, w2Wages: Cents, netProfit: Cents, halfSe: Cents): Cents {
  const agi = w2Wages + netProfit - halfSe;
  const beforeQbi = Math.max(0, agi - cfg.standardDeductionSingle);
  const qbiBase = Math.max(0, netProfit - halfSe);
  const qbi = Math.min(qbiBase * cfg.qbiRate, beforeQbi * cfg.qbiRate);
  return bracketTax(beforeQbi - qbi, cfg.bracketsSingle);
}

export function estimateSelfEmploymentTax(input: SelfEmploymentInput, cfg: TaxYearConfig = TAX_2026): TaxEstimate {
  const net = Math.max(0, input.netProfit);
  const w2 = Math.max(0, input.w2Wages);

  // Under $400 of net earnings there is no SE tax; income tax still applies below.
  const seBase = net >= d(400) ? net * cfg.seFactor : 0;
  const ssRoom = Math.max(0, cfg.socialSecurityWageBase - w2);
  const ss = Math.min(seBase, ssRoom) * cfg.socialSecurityRate;
  const medicare = seBase * cfg.medicareRate;
  const seTax = Math.round(ss + medicare);
  const halfSe = seTax / 2;

  const fedWith = federalIncomeTax(cfg, w2, net, halfSe);
  const fedWithout = federalIncomeTax(cfg, w2, 0, 0);
  const federalIncomeTaxAttributable = Math.max(0, fedWith - fedWithout);

  const paTax = Math.round(net * cfg.paRate);
  const phillyNpt = Math.round(net * cfg.phillyNptRate);

  const total = seTax + federalIncomeTaxAttributable + paTax + phillyNpt;
  return {
    year: cfg.year,
    netProfit: net,
    seTax,
    federalIncomeTaxAttributable,
    federalTotal: fedWith,
    paTax,
    phillyNpt,
    total,
    setAsideRate: net === 0 ? 0 : total / net,
    quarterlyPayment: Math.round(total / 4),
    notes: cfg.notes,
  };
}

export interface QuarterDue {
  label: string;
  /** ISO date YYYY-MM-DD */
  due: string;
  covers: string;
}

/** Federal estimated-payment due dates (weekend adjustments are not applied; check IRS calendar). */
export function estimatedPaymentSchedule(taxYear: number): QuarterDue[] {
  return [
    { label: "Q1", due: `${taxYear}-04-15`, covers: "Jan 1 – Mar 31" },
    { label: "Q2", due: `${taxYear}-06-15`, covers: "Apr 1 – May 31" },
    { label: "Q3", due: `${taxYear}-09-15`, covers: "Jun 1 – Aug 31" },
    { label: "Q4", due: `${taxYear + 1}-01-15`, covers: "Sep 1 – Dec 31" },
  ];
}

export function nextQuarterDue(today: string, taxYear: number): QuarterDue | null {
  return estimatedPaymentSchedule(taxYear).find((q) => q.due >= today) ?? null;
}

/** Project a year-to-date figure to a full year based on completed months (1-12). */
export function annualize(ytd: Cents, monthsElapsed: number): Cents {
  const m = Math.min(12, Math.max(1, monthsElapsed));
  return Math.round((ytd * 12) / m);
}
