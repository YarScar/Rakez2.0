/** Pure rules for the paw-break games and the cat reward album. No I/O in here. */

export type ActivityKey = "candles" | "notes" | "calm" | "cake" | "bubbles" | "treats" | "paint" | "mice" | "laser" | "pet" | "tower" | "globe" | "copycat";

export interface ActivityInfo {
  key: ActivityKey;
  title: string;
  blurb: string;
  seconds: number;
  /** Highest score a single honest run can reach; the server rejects anything above it. */
  maxPoints: number;
  handHint: string;
  pointerHint: string;
}

export const ACTIVITIES: Record<ActivityKey, ActivityInfo> = {
  candles: {
    key: "candles",
    title: "Birthday candles",
    blurb: "Pinch each candle, carry it over, and let go on the cake.",
    seconds: 30,
    maxPoints: 4,
    handHint: "Pinch thumb and index finger to grab. Open your fingers to drop.",
    pointerHint: "Press and hold on a candle, drag it to the cake, let go.",
  },
  notes: {
    key: "notes",
    title: "Note match",
    blurb: "A note shows up. Slide your finger across the screen to find it.",
    seconds: 30,
    maxPoints: 60,
    handHint: "Move your index finger left and right. Each zone is a different note.",
    pointerHint: "Move the mouse (or drag your finger) across the keys.",
  },
  calm: {
    key: "calm",
    title: "Calming flow",
    blurb: "Open your hand as you breathe in, soften it as you breathe out.",
    seconds: 60,
    maxPoints: 60,
    handHint: "Open palm to breathe in, relaxed fist to breathe out, anything while holding.",
    pointerHint: "Hold the mouse button down while you breathe in, let go as you breathe out.",
  },
  cake: {
    key: "cake",
    title: "Spin the cake",
    blurb: "Grab the birthday cake and spin it. Every quarter turn is a confetti burst and a yippie.",
    seconds: 30,
    maxPoints: 80,
    handHint: "Pinch and drag sideways to spin the cake. Let go and it keeps coasting.",
    pointerHint: "Press and drag sideways on the cake. Flick it for a big spin.",
  },
  bubbles: {
    key: "bubbles",
    title: "Bubble pop",
    blurb: "Soap bubbles float up. Poke them with a fingertip before they escape.",
    seconds: 30,
    maxPoints: 90,
    handHint: "Point with your index finger and touch the bubbles. Small ones are worth double.",
    pointerHint: "Move the mouse (or drag your finger) through the bubbles to pop them.",
  },
  treats: {
    key: "treats",
    title: "Fish catch",
    blurb: "Slide the cat left and right to catch falling fish. Dodge the socks.",
    seconds: 30,
    maxPoints: 70,
    handHint: "Move your hand left and right. The cat follows your index finger.",
    pointerHint: "Move the mouse (or drag your finger) left and right.",
  },
  paint: {
    key: "paint",
    title: "Paw painting",
    blurb: "Paint the whole page in rainbow. Points for every patch of paper you cover.",
    seconds: 40,
    maxPoints: 60,
    handHint: "Pinch to put the brush down, open your fingers to lift it.",
    pointerHint: "Press and drag to paint.",
  },
  mice: {
    key: "mice",
    title: "Whack-a-mouse",
    blurb: "Mice peek out of nine holes. Boop each one before it ducks back down.",
    seconds: 30,
    maxPoints: 60,
    handHint: "Touch a mouse with your index fingertip.",
    pointerHint: "Click or tap the mice.",
  },
  laser: {
    key: "laser",
    title: "Laser chase",
    blurb: "A red dot wanders around. Keep your paw on it as long as you can.",
    seconds: 30,
    maxPoints: 120,
    handHint: "Follow the dot with your index fingertip.",
    pointerHint: "Follow the dot with the mouse (or your finger).",
  },
  pet: {
    key: "pet",
    title: "Pet the cat",
    blurb: "A very important cat needs petting. Sweep back and forth across its back.",
    seconds: 30,
    maxPoints: 100,
    handHint: "Wave your hand side to side over the cat. Big, slow sweeps count.",
    pointerHint: "Drag the mouse (or your finger) back and forth over the cat.",
  },
  tower: {
    key: "tower",
    title: "Block tower",
    blurb: "Stack sliding 3D blocks as high as you can. Land them squarely or they get trimmed.",
    seconds: 45,
    maxPoints: 80,
    handHint: "Pinch to drop the block. A near-perfect drop keeps its full size and scores a bonus.",
    pointerHint: "Click, tap or press space to drop the block.",
  },
  globe: {
    key: "globe",
    title: "Snow globe",
    blurb: "Shake a little 3D snow globe and watch the flurry. The more you wave, the more points.",
    seconds: 30,
    maxPoints: 100,
    handHint: "Wave your hand around, up and down or side to side. Big, quick motions count.",
    pointerHint: "Wiggle the mouse (or your finger) around fast.",
  },
  copycat: {
    key: "copycat",
    title: "Copycat",
    blurb: "Watch the pads light up, then play the pattern back. It gets one step longer each time.",
    seconds: 60,
    maxPoints: 40,
    handHint: "Hover your index finger over a pad for about half a second to press it.",
    pointerHint: "Click or tap the pads.",
  },
};

export const ACTIVITY_KEYS = Object.keys(ACTIVITIES) as ActivityKey[];

/* ------------------------------ cats ------------------------------ */

export interface CatReward {
  key: string;
  src: string;
  title: string;
}

const CAT_TITLES = [
  "Hang Loose Cat",
  "Supervisor Cat",
  "Tiny Alert",
  "Certified Good Job",
  "Professional Napper",
  "The Stare",
  "Gold-Star Gremlin",
  "Unbothered Loaf",
  "Snack Inspector",
  "Chief Vibes Officer",
  "Zoomies Pending",
  "Cat of Approval",
];

export const CATS: CatReward[] = CAT_TITLES.map((title, i) => {
  const n = String(i + 1).padStart(2, "0");
  return { key: `cat-${n}`, src: `/cats/cat-${n}.png`, title };
});

export function catByKey(key: string): CatReward | undefined {
  return CATS.find((c) => c.key === key);
}

/**
 * Picks a random cat, preferring ones you haven't collected yet so the album fills up.
 * Once you have them all it keeps handing out random repeats. `rng` returns [0, 1).
 */
export function pickReward(collected: ReadonlySet<string>, rng: () => number = Math.random): { cat: CatReward; isNew: boolean } {
  const fresh = CATS.filter((c) => !collected.has(c.key));
  const pool = fresh.length > 0 ? fresh : CATS;
  const idx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return { cat: pool[idx]!, isNew: fresh.length > 0 };
}

const CHEERS = [
  "Purrfect!",
  "Look at you go!",
  "Hands of a champion.",
  "The cat is impressed.",
  "Zero notes. Chef's kiss.",
  "That was smooth.",
  "Nine lives, ten points.",
  "Whisker-twitching good.",
  "You did the thing!",
  "Gold star, no paperwork.",
];
const SOFT_CHEERS = [
  "No points this time. The cat still thinks you're great.",
  "That one got away. Try again when you feel like it.",
  "Even cats miss the jump sometimes.",
];

export function pickCheer(points: number, rng: () => number = Math.random): string {
  const list = points > 0 ? CHEERS : SOFT_CHEERS;
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]!;
}

/** Consecutive days with at least one session, ending today (or yesterday, so the streak isn't lost before you play). */
export function currentStreak(playedDays: readonly string[], today: string): number {
  const days = new Set(playedDays);
  const dayBefore = (iso: string) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };
  let cursor = days.has(today) ? today : dayBefore(today);
  let n = 0;
  while (days.has(cursor)) {
    n += 1;
    cursor = dayBefore(cursor);
  }
  return n;
}
