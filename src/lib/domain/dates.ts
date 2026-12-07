/** Calendar-date helpers. Dates are plain 'YYYY-MM-DD' strings (no time zones at rest). */

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(s: string): boolean {
  const m = ISO.exec(s);
  if (!m) return false;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return dt.getUTCFullYear() === Number(m[1]) && dt.getUTCMonth() === Number(m[2]) - 1 && dt.getUTCDate() === Number(m[3]);
}

export function todayIn(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return parts; // en-CA yields YYYY-MM-DD
}

function toUtc(iso: string): Date {
  const m = ISO.exec(iso);
  if (!m) throw new Error(`Bad ISO date: ${iso}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function fromUtc(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const dt = toUtc(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromUtc(dt);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(iso: string): number {
  return toUtc(iso).getUTCDay();
}

/** Monday on or before the given date. */
export function startOfWeek(iso: string): string {
  const wd = weekday(iso);
  return addDays(iso, wd === 0 ? -6 : 1 - wd);
}

export function endOfWeek(iso: string): string {
  return addDays(startOfWeek(iso), 6);
}

/** 'YYYY-MM' of a date. */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export function monthBounds(month: string): { start: string; end: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) throw new Error(`Bad month: ${month}`);
  const start = `${month}-01`;
  const end = fromUtc(new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)));
  return { start, end };
}

export function monthLabel(month: string): string {
  const { start } = monthBounds(month);
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(toUtc(start));
}

export function monthName(month: string): string {
  const { start } = monthBounds(month);
  return new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(toUtc(start));
}

/** M/D/YYYY, the format used in the Inc hour-log sheet. */
export function formatSheetDate(iso: string): string {
  const dt = toUtc(iso);
  return `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}/${dt.getUTCFullYear()}`;
}

/** Parse M/D/YYYY, M/D/YY (assumes 20YY) or YYYY-MM-DD; returns null for M/D with no year. */
export function parseSheetDate(s: string): string | null {
  const t = s.trim();
  if (isIsoDate(t)) return t;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t);
  if (!m) return null;
  const year = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const iso = `${year}-${String(Number(m[1])).padStart(2, "0")}-${String(Number(m[2])).padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

export function formatLongDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(toUtc(iso));
}

export function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(toUtc(iso));
}

export function daysBetween(a: string, b: string): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);
}
