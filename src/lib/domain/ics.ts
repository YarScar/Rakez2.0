import { endTime, firstOnOrAfter, toRRule, type RecurringBlock } from "./recurring";

/** RFC 5545 helpers so the Mon/Fri blocks can go into ANY calendar app, no Google needed. */

export function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold lines longer than 75 octets as the spec requires. */
export function fold(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const len = Buffer.byteLength(ch);
    if (bytes + len > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += len;
  }
  out.push(current);
  return out.join("\r\n ");
}

const compactDate = (iso: string) => iso.replaceAll("-", "");
const compactTime = (hhmm: string) => `${hhmm.replace(":", "")}00`;

export interface IcsOptions {
  timeZone: string;
  /** First date to anchor recurrence from (YYYY-MM-DD). */
  from: string;
  calName?: string;
}

export function blocksToIcs(blocks: RecurringBlock[], opts: IcsOptions): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Nook//Job hunt blocks//EN",
    "CALSCALE:GREGORIAN",
    `X-WR-CALNAME:${escapeText(opts.calName ?? "Nook")}`,
  ];
  for (const b of blocks) {
    const start = firstOnOrAfter(opts.from, b.weekdays);
    lines.push(
      "BEGIN:VEVENT",
      `UID:nook-block-${b.id}@nook.local`,
      `DTSTAMP:${compactDate(opts.from)}T000000Z`,
      `DTSTART;TZID=${opts.timeZone}:${compactDate(start)}T${compactTime(b.startTime)}`,
      `DTEND;TZID=${opts.timeZone}:${compactDate(start)}T${compactTime(endTime(b.startTime, b.durationMin))}`,
      toRRule(b.weekdays),
      `SUMMARY:${escapeText(b.title)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeText(b.title)}`,
      "TRIGGER:-PT30M",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
