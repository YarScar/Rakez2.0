/** Duration helpers. All durations are whole seconds. */

export function formatHMM(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}:${String(m).padStart(2, "0")}`;
}

/** Google Sheets duration format, e.g. 1:30:00 */
export function formatHMS(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

export function toDecimalHours(totalSeconds: number): number {
  return Math.round((totalSeconds / 3600) * 100) / 100;
}

/**
 * Parse human duration input into seconds. Accepts:
 *  "1:30", "1:30:15", "1.5", "1.5h", "90m", "1h30m", "1h 30", "45"(minutes if < 10? no: bare numbers are hours)
 * Returns null when the input cannot be understood.
 */
export function parseDuration(input: string): number | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;

  const colon = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(raw);
  if (colon) {
    return Number(colon[1]) * 3600 + Number(colon[2]) * 60 + Number(colon[3] ?? 0);
  }

  const hm = /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?|rs?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:ute)?s?)?)?$/.exec(raw);
  if (hm && (hm[1] !== undefined || hm[2] !== undefined)) {
    return Math.round(Number(hm[1] ?? 0) * 3600 + Number(hm[2] ?? 0) * 60);
  }

  const hPlusMin = /^(\d+)\s*h\s*(\d+)$/.exec(raw);
  if (hPlusMin) return Number(hPlusMin[1]) * 3600 + Number(hPlusMin[2]) * 60;

  const bare = /^(\d+(?:\.\d+)?)$/.exec(raw);
  if (bare) return Math.round(Number(bare[1]) * 3600);

  return null;
}

export type RoundMode = "nearest" | "up" | "down";

export function roundToIncrement(totalSeconds: number, incrementSeconds: number, mode: RoundMode = "nearest"): number {
  if (incrementSeconds <= 0) return Math.round(totalSeconds);
  const q = totalSeconds / incrementSeconds;
  const n = mode === "up" ? Math.ceil(q) : mode === "down" ? Math.floor(q) : Math.round(q);
  return n * incrementSeconds;
}
