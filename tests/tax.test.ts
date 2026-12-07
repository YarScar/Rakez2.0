import { describe, expect, it } from "vitest";
import { annualize, bracketTax, estimateSelfEmploymentTax, estimatedPaymentSchedule, nextQuarterDue, TAX_2026 } from "@/lib/domain/tax";
import { toCents } from "@/lib/domain/money";

const $ = (n: number) => toCents(n);

describe("bracketTax", () => {
  it("is zero for zero or negative income", () => {
    expect(bracketTax(0, TAX_2026.bracketsSingle)).toBe(0);
    expect(bracketTax(-5, TAX_2026.bracketsSingle)).toBe(0);
  });
  it("applies marginal brackets", () => {
    // 12,400 at 10% + 7,600 at 12%
    expect(bracketTax($(20_000), TAX_2026.bracketsSingle)).toBe($(1240 + 912));
  });
});

describe("estimateSelfEmploymentTax", () => {
  it("matches a hand calculation for $40,000 profit and no W-2", () => {
    const e = estimateSelfEmploymentTax({ netProfit: $(40_000), w2Wages: 0 });
    // SE: 40,000 x .9235 = 36,940 x 15.3% = 5,651.82
    expect(Math.abs(e.seTax - $(5651.82))).toBeLessThanOrEqual(2);
    // AGI 37,174.09; minus std 16,100 = 21,074.09; QBI = 20% of capped QBI (21,074.09 -> 4,214.82)
    // taxable 16,859.27 -> 1,240 + 4,459.27 x 12% = 1,775.11
    expect(Math.abs(e.federalIncomeTaxAttributable - $(1775.11))).toBeLessThanOrEqual(2);
    expect(e.paTax).toBe($(40_000 * 0.0307));
    expect(e.phillyNpt).toBe($(40_000 * 0.0374));
    expect(e.total).toBe(e.seTax + e.federalIncomeTaxAttributable + e.paTax + e.phillyNpt);
    expect(e.setAsideRate).toBeGreaterThan(0.25);
    expect(e.setAsideRate).toBeLessThan(0.4);
    expect(e.quarterlyPayment).toBe(Math.round(e.total / 4));
  });

  it("charges nothing on zero profit", () => {
    const e = estimateSelfEmploymentTax({ netProfit: 0, w2Wages: $(20_000) });
    expect(e.total).toBe(0);
    expect(e.setAsideRate).toBe(0);
  });

  it("skips SE tax under $400 of net earnings", () => {
    expect(estimateSelfEmploymentTax({ netProfit: $(399), w2Wages: 0 }).seTax).toBe(0);
  });

  it("taxes extra profit at a higher federal rate when W-2 wages fill lower brackets", () => {
    const alone = estimateSelfEmploymentTax({ netProfit: $(20_000), w2Wages: 0 });
    const stacked = estimateSelfEmploymentTax({ netProfit: $(20_000), w2Wages: $(45_000) });
    expect(stacked.federalIncomeTaxAttributable).toBeGreaterThan(alone.federalIncomeTaxAttributable);
  });

  it("limits Social Security tax by the wage base left after W-2 wages", () => {
    const high = estimateSelfEmploymentTax({ netProfit: $(50_000), w2Wages: $(184_500) });
    const none = estimateSelfEmploymentTax({ netProfit: $(50_000), w2Wages: 0 });
    expect(high.seTax).toBeLessThan(none.seTax);
    // only the 2.9% Medicare piece remains
    expect(Math.abs(high.seTax - Math.round(5_000_000 * 0.9235 * 0.029))).toBeLessThanOrEqual(2);
  });

  it("never returns negative values for negative input", () => {
    const e = estimateSelfEmploymentTax({ netProfit: -$(1000), w2Wages: 0 });
    expect(e.total).toBe(0);
  });
});

describe("schedule", () => {
  it("lists four quarterly dates with Q4 in the next year", () => {
    const s = estimatedPaymentSchedule(2026);
    expect(s.map((q) => q.due)).toEqual(["2026-04-15", "2026-06-15", "2026-09-15", "2027-01-15"]);
  });
  it("finds the next due date", () => {
    expect(nextQuarterDue("2026-12-03", 2026)?.label).toBe("Q4");
    expect(nextQuarterDue("2027-02-01", 2026)).toBeNull();
  });
  it("annualizes year-to-date totals", () => {
    expect(annualize($(10_000), 5)).toBe($(24_000));
    expect(annualize($(10_000), 99)).toBe($(10_000));
  });
});
