/** Small, silly lines in the cat's voice. Deterministic per day, so the page doesn't flicker on refresh. */
const QUIPS = [
  "one thing at a time. the cat has only ever knocked one cup off the table per minute.",
  "if it fits, you sit. if it's due, you do.",
  "tiny steps. big stretch.",
  "you have zero emergencies and one sunbeam. go.",
  "knock one task off the desk. gently. like a cat would.",
  "invoices do not send themselves. i have asked.",
  "future you is watching. so is the cat.",
  "loaf mode is for after the application block.",
  "hydrate. then ignore the little red badges like a cat ignores its name.",
  "progress, not purrfection.",
  "you don't have to do it all. you have to do the next thing.",
  "nap is also a plan. a short one.",
];

export function quipFor(isoDate: string): string {
  const [y = "0", m = "0", d = "0"] = isoDate.split("-");
  const n = Number(y) * 372 + Number(m) * 31 + Number(d);
  return QUIPS[n % QUIPS.length] ?? QUIPS[0]!;
}

/** Captions under empty states, keyed by the old emoji each page already passes in. */
export const EMPTY_CAPTIONS: Record<string, string> = {
  "🕊️": "the cat approves.",
  "🌤️": "suspiciously calm in here.",
  "🧾": "the cat is not an accountant, but it is waiting.",
  "🌧️": "no money yet. the cat is judging the sky, not you.",
  "🧮": "numbers are napping.",
  "🫧": "nothing here. just vibes.",
  "🛒": "wallet is loafing.",
  "📭": "empty mailbox. the cat checked twice.",
  "🕰️": "time is a flat circle, and also empty.",
};
