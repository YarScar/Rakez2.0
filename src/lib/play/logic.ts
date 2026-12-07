/**
 * Pure game logic for the three paw-break games. No camera, no DOM, no React: everything here
 * takes plain numbers, so it is easy to test. Coordinates are "stage" coordinates: x and y run
 * 0..1 across the (mirrored) camera picture, like looking in a mirror.
 */

export interface Pt {
  x: number;
  y: number;
}
export interface Landmark extends Pt {
  z?: number;
}

/* ----------------------------- hand maths ----------------------------- */

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** MediaPipe gives x as "left of the raw image"; the on-screen picture is mirrored. */
export const mirror = (p: Pt): Pt => ({ x: 1 - p.x, y: p.y });

/** Thumb tip (4) to index tip (8), as a fraction of the longer side of the frame. */
export function pinchDistance(lm: readonly Landmark[], frame: { w: number; h: number }): number {
  const a = lm[4];
  const b = lm[8];
  if (!a || !b) return Number.POSITIVE_INFINITY;
  return Math.hypot((a.x - b.x) * frame.w, (a.y - b.y) * frame.h) / Math.max(frame.w, frame.h);
}

/** 0 = relaxed fist, 1 = fully open palm. Based on how far the fingertips are from the wrist, relative to palm size. */
export function handOpenness(lm: readonly Landmark[]): number {
  const wrist = lm[0];
  const knuckle = lm[9];
  if (!wrist || !knuckle) return 0;
  const palm = dist(wrist, knuckle);
  if (palm < 1e-6) return 0;
  const tips = [8, 12, 16, 20].map((i) => lm[i]).filter((p): p is Landmark => Boolean(p));
  if (tips.length === 0) return 0;
  const ratio = tips.reduce((s, t) => s + dist(wrist, t), 0) / tips.length / palm;
  // closed fist is around 1.0-1.2 palms, open hand around 1.8-2.1
  return clamp01((ratio - 1.15) / (1.85 - 1.15));
}

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Low-pass filter: keeps a fraction `alpha` of the old value, which calms jitter. */
export function smooth(prev: number | null, next: number, alpha = 0.65): number {
  return prev === null ? next : prev * alpha + next * (1 - alpha);
}
export function smoothPt(prev: Pt | null, next: Pt, alpha = 0.65): Pt {
  return prev === null ? next : { x: smooth(prev.x, next.x, alpha), y: smooth(prev.y, next.y, alpha) };
}

/* ----------------------------- pinch (with hysteresis) ----------------------------- */

export interface PinchState {
  smoothed: number | null;
  down: boolean;
}
export const newPinch = (): PinchState => ({ smoothed: null, down: false });

// Same feel as the original Rakez: grab at ~40px, let go at ~60px on a 640px-wide picture.
export const PINCH_DOWN = 40 / 640;
export const PINCH_UP = 60 / 640;

/** Feeds one distance reading in. Needs to get closer to start a pinch than to keep one, so it doesn't flicker. */
export function updatePinch(state: PinchState, distance: number): { state: PinchState; event: "down" | "up" | null } {
  const smoothed = smooth(state.smoothed, distance);
  const down = state.down ? smoothed < PINCH_UP : smoothed < PINCH_DOWN;
  const event = down && !state.down ? "down" : !down && state.down ? "up" : null;
  return { state: { smoothed, down }, event };
}

/* ----------------------------- candles ----------------------------- */

export const CAKE = { x: 0.4, y: 0.3, w: 0.34, h: 0.56 } as const;
export const MAX_CANDLES = 4;
const GRAB_RADIUS = 0.11;

export interface Slot extends Pt {
  id: number;
}
export interface PlacedCandle extends Pt {
  id: number;
  rotation: number;
}
export interface CandleState {
  tray: Slot[];
  held: number | null;
  placed: PlacedCandle[];
}

export function newCandles(): CandleState {
  return {
    tray: [0, 1, 2, 3].map((i) => ({ id: i + 1, x: 0.14, y: 0.2 + i * 0.2 })),
    held: null,
    placed: [],
  };
}

export const isOverCake = (p: Pt) => p.x >= CAKE.x && p.x <= CAKE.x + CAKE.w && p.y >= CAKE.y && p.y <= CAKE.y + CAKE.h;

/** Pick up the nearest candle that is still in the tray, if the cursor is close enough. */
export function grab(state: CandleState, cursor: Pt): CandleState {
  if (state.held !== null) return state;
  let best: Slot | null = null;
  let bestD = GRAB_RADIUS;
  for (const s of state.tray) {
    if (state.placed.some((p) => p.id === s.id)) continue;
    const d = dist(cursor, s);
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best ? { ...state, held: best.id } : state;
}

export type DropOutcome = "placed" | "returned" | "nothing";

/** Let go: over the cake the candle sticks there, anywhere else it hops back to the tray. */
export function drop(state: CandleState, cursor: Pt, rng: () => number = Math.random): { state: CandleState; outcome: DropOutcome } {
  if (state.held === null) return { state, outcome: "nothing" };
  if (isOverCake(cursor) && state.placed.length < MAX_CANDLES) {
    const candle: PlacedCandle = { id: state.held, x: cursor.x, y: cursor.y, rotation: rng() * 20 - 10 };
    return { state: { ...state, held: null, placed: [...state.placed, candle] }, outcome: "placed" };
  }
  return { state: { ...state, held: null }, outcome: "returned" };
}

export const candlesDone = (s: CandleState) => s.placed.length >= MAX_CANDLES;

/* ----------------------------- notes ----------------------------- */

export const NOTES: ReadonlyArray<{ name: string; freq: number }> = [
  { name: "C", freq: 261.63 },
  { name: "D", freq: 293.66 },
  { name: "E", freq: 329.63 },
  { name: "F", freq: 349.23 },
  { name: "G", freq: 392.0 },
  { name: "A", freq: 440.0 },
  { name: "B", freq: 493.88 },
  { name: "C²", freq: 523.25 },
];

/** Which key is under x (0..1, mirrored)? */
export function noteIndexForX(x: number): number {
  return Math.min(NOTES.length - 1, Math.max(0, Math.floor(clamp01(x) * NOTES.length)));
}

/** A random key that isn't the one we just had. */
export function nextTarget(previous: number | null, rng: () => number = Math.random): number {
  let n = Math.floor(rng() * NOTES.length) % NOTES.length;
  if (n === previous) n = (n + 1 + Math.floor(rng() * (NOTES.length - 1))) % NOTES.length;
  return n;
}

/* ----------------------------- calm ----------------------------- */

export type BreathPhase = "inhale" | "hold" | "exhale";
const CYCLE: ReadonlyArray<{ phase: BreathPhase; sec: number }> = [
  { phase: "inhale", sec: 4 },
  { phase: "hold", sec: 2 },
  { phase: "exhale", sec: 6 },
];
export const BREATH_CYCLE_SEC = CYCLE.reduce((s, c) => s + c.sec, 0);

export function breathAt(elapsedSec: number): { phase: BreathPhase; progress: number } {
  let t = ((elapsedSec % BREATH_CYCLE_SEC) + BREATH_CYCLE_SEC) % BREATH_CYCLE_SEC;
  for (const c of CYCLE) {
    if (t < c.sec) return { phase: c.phase, progress: t / c.sec };
    t -= c.sec;
  }
  return { phase: "inhale", progress: 0 };
}

/** Is the hand doing what the breath asks? Holding is always fine. */
export function inSync(phase: BreathPhase, openness: number): boolean {
  if (phase === "inhale") return openness >= 0.6;
  if (phase === "exhale") return openness <= 0.4;
  return true;
}

/* ------------------------- more games ------------------------- */

/** Quarter turns the cake has been spun through (direction does not matter). */
export const quarterTurns = (totalRadians: number) => Math.floor(Math.abs(totalRadians) / (Math.PI / 2));

/** Spin inertia: velocity decays toward zero; tiny values snap to rest. */
export function coast(velocity: number, dtSec: number): number {
  const v = velocity * Math.pow(0.04, dtSec);
  return Math.abs(v) < 0.01 ? 0 : v;
}

export interface Floater extends Pt {
  r: number;
  vy: number;
  hue: number;
}

/** A bubble is poked when the cursor is inside it (stage coords, aspect-corrected to pixels). */
export function bubbleHit(b: Floater, cursor: Pt, stage = { w: 800, h: 600 }): boolean {
  return Math.hypot((b.x - cursor.x) * stage.w, (b.y - cursor.y) * stage.h) <= b.r + 6;
}

/** Small bubbles are harder to hit, so they pay double. */
export const bubbleValue = (b: Floater) => (b.r < 30 ? 2 : 1);

export type Falling = Pt & { kind: "fish" | "sock"; vy: number };

/** Catching needs the item at basket height and within reach horizontally. */
export function caught(item: Falling, catX: number, reach = 0.1, floorY = 0.84): boolean {
  return item.y >= floorY && item.y <= floorY + 0.1 && Math.abs(item.x - catX) <= reach;
}

export const catchScore = (kind: Falling["kind"]) => (kind === "fish" ? 1 : -2);

export const PAINT_COLS = 16;
export const PAINT_ROWS = 12;

/** Index of the paper patch under a point, or null if outside the page. */
export function paintCell(p: Pt): number | null {
  if (p.x < 0 || p.x >= 1 || p.y < 0 || p.y >= 1) return null;
  return Math.floor(p.y * PAINT_ROWS) * PAINT_COLS + Math.floor(p.x * PAINT_COLS);
}

/** Four covered patches make a point. */
export const paintPoints = (covered: number) => Math.floor(covered / 4);

/* ---------------- whack-a-mouse, laser chase, pet the cat ---------------- */

export const HOLES = 9;
export const holeCenter = (i: number): Pt => ({ x: 0.2 + 0.3 * (i % 3), y: 0.26 + 0.26 * Math.floor(i / 3) });

export function holeHit(i: number, cursor: Pt, radiusPx = 72, stage = { w: 800, h: 600 }): boolean {
  const c = holeCenter(i);
  return Math.hypot((c.x - cursor.x) * stage.w, (c.y - cursor.y) * stage.h) <= radiusPx;
}

/** Is the cursor on the laser dot? */
export function onDot(dot: Pt, cursor: Pt, radiusPx = 64, stage = { w: 800, h: 600 }): boolean {
  return Math.hypot((dot.x - cursor.x) * stage.w, (dot.y - cursor.y) * stage.h) <= radiusPx;
}

/** A wandering dot: smooth looping path across the stage. */
export function dotAt(tSec: number): Pt {
  return { x: 0.5 + 0.36 * Math.sin(tSec * 0.9) * Math.cos(tSec * 0.23), y: 0.5 + 0.34 * Math.sin(tSec * 1.3 + 1) };
}

export interface PetState {
  lastX: number | null;
  dir: -1 | 0 | 1;
  travel: number;
}
export const newPet = (): PetState => ({ lastX: null, dir: 0, travel: 0 });

/** A stroke is one sweep across the cat: it counts when the direction flips after enough distance. */
export function petStroke(s: PetState, x: number, minTravel = 0.07): { state: PetState; stroke: boolean } {
  if (s.lastX === null) return { state: { lastX: x, dir: 0, travel: 0 }, stroke: false };
  const dx = x - s.lastX;
  if (Math.abs(dx) < 0.004) return { state: s, stroke: false };
  const dir = dx > 0 ? 1 : -1;
  if (s.dir !== 0 && dir !== s.dir) {
    return { state: { lastX: x, dir, travel: Math.abs(dx) }, stroke: s.travel >= minTravel };
  }
  return { state: { lastX: x, dir, travel: s.travel + Math.abs(dx) }, stroke: false };
}

/* ---------------- block tower, snow globe, copycat ---------------- */

export interface Trim {
  center: number;
  width: number;
  perfect: boolean;
  /** The sliced-off part that falls away (absent on a perfect drop). */
  cut?: { center: number; width: number };
}

/** Drop a sliding block (centre/width on one axis) onto the block below. Null means it missed. */
export function trimBlock(prevCenter: number, prevWidth: number, curCenter: number, curWidth: number, perfectTol = 0.08): Trim | null {
  const pMin = prevCenter - prevWidth / 2;
  const pMax = prevCenter + prevWidth / 2;
  const cMin = curCenter - curWidth / 2;
  const cMax = curCenter + curWidth / 2;
  const lo = Math.max(pMin, cMin);
  const hi = Math.min(pMax, cMax);
  if (hi - lo < 0.05) return null;
  if (Math.abs(curCenter - prevCenter) < perfectTol) return { center: prevCenter, width: prevWidth, perfect: true };
  const cut = cMax > pMax ? { center: (pMax + cMax) / 2, width: cMax - pMax } : { center: (cMin + pMin) / 2, width: pMin - cMin };
  return { center: (lo + hi) / 2, width: hi - lo, perfect: false, cut };
}

/** Triangle wave in [-range, range]; `phase` is distance travelled. */
export function slide(phase: number, range: number): number {
  const p = ((phase / (range * 2)) % 2 + 2) % 2;
  return (p < 1 ? p : 2 - p) * range * 2 - range;
}

/** Hand/mouse speed (stage widths per second) between two cursor samples. */
export function cursorSpeed(a: Pt, b: Pt, dtSec: number, stage = { w: 800, h: 600 }): number {
  return dtSec > 0 ? Math.hypot((b.x - a.x) * stage.w, (b.y - a.y) * stage.h) / stage.w / dtSec : 0;
}

/** Energy from a shake: only real waving counts, and very fast flicks are capped. */
export const shakeEnergy = (speed: number, dtSec: number) => (speed > 0.4 ? Math.min(speed, 4) * dtSec : 0);
export const shakePoints = (energy: number) => Math.floor(energy * 1.5);

/** The four colour pads of Copycat: 2x2 with gaps. */
export function padAt(p: Pt): number | null {
  const col = p.x >= 0.1 && p.x <= 0.48 ? 0 : p.x >= 0.52 && p.x <= 0.9 ? 1 : null;
  const row = p.y >= 0.08 && p.y <= 0.48 ? 0 : p.y >= 0.52 && p.y <= 0.92 ? 1 : null;
  return col === null || row === null ? null : row * 2 + col;
}
export const PAD_COUNT = 4;
export const extendSequence = (seq: readonly number[], rng: () => number = Math.random): number[] => [...seq, Math.floor(rng() * PAD_COUNT)];
