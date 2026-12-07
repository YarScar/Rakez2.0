import { addDays, weekday } from "./dates";

export interface RecurringBlock {
  id: number;
  title: string;
  /** 0 = Sunday … 6 = Saturday */
  weekdays: number[];
  /** 'HH:MM' local start */
  startTime: string;
  durationMin: number;
}

export interface Occurrence {
  blockId: number;
  title: string;
  date: string;
  startTime: string;
  durationMin: number;
}

export function occurrencesBetween(blocks: RecurringBlock[], from: string, to: string): Occurrence[] {
  const out: Occurrence[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const wd = weekday(d);
    for (const b of blocks) {
      if (b.weekdays.includes(wd)) {
        out.push({ blockId: b.id, title: b.title, date: d, startTime: b.startTime, durationMin: b.durationMin });
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
}

const RRULE_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

/** RFC 5545 recurrence rule for Google Calendar, e.g. RRULE:FREQ=WEEKLY;BYDAY=MO,FR */
export function toRRule(weekdays: number[]): string {
  const days = [...new Set(weekdays)].sort((a, b) => a - b).map((d) => RRULE_DAYS[d]);
  if (days.length === 0) throw new Error("A recurring block needs at least one weekday.");
  return `RRULE:FREQ=WEEKLY;BYDAY=${days.join(",")}`;
}

export function endTime(startTime: string, durationMin: number): string {
  const [h, m] = startTime.split(":").map(Number) as [number, number];
  const total = h * 60 + m + durationMin;
  const hh = Math.floor(total / 60) % 24;
  return `${String(hh).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function firstOnOrAfter(from: string, weekdays: number[]): string {
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(from, i);
    if (weekdays.includes(weekday(d))) return d;
  }
  throw new Error("No matching weekday.");
}
