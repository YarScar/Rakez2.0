/** Money is always integer cents. Never floats at rest. */

export type Cents = number;

export function toCents(dollars: number | string): Cents {
  const n = typeof dollars === "string" ? Number(dollars.replace(/[$,\s]/g, "")) : dollars;
  if (!Number.isFinite(n)) throw new Error(`Not a money amount: ${String(dollars)}`);
  return Math.round(n * 100);
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function formatUSD(cents: Cents): string {
  return usd.format(cents / 100);
}

export function formatUSDWhole(cents: Cents): string {
  return usdWhole.format(cents / 100);
}

/** Amount earned for `seconds` of work at `hourlyRateCents`, rounded to the nearest cent. */
export function amountForSeconds(seconds: number, hourlyRateCents: Cents): Cents {
  return Math.round((seconds * hourlyRateCents) / 3600);
}

export function pct(part: number, whole: number): number {
  return whole === 0 ? 0 : part / whole;
}

export function formatPct(ratio: number, digits = 0): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}
