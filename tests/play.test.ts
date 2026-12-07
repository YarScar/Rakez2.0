import { describe, expect, it } from "vitest";
import { ACTIVITIES, ACTIVITY_KEYS, CATS, currentStreak, pickCheer, pickReward } from "@/lib/domain/play";
import {
  BREATH_CYCLE_SEC,
  CAKE,
  MAX_CANDLES,
  NOTES,
  PINCH_DOWN,
  PINCH_UP,
  HOLES,
  PAD_COUNT,
  cursorSpeed,
  extendSequence,
  padAt,
  shakeEnergy,
  shakePoints,
  slide,
  trimBlock,
  PAINT_COLS,
  PAINT_ROWS,
  breathAt,
  bubbleHit,
  bubbleValue,
  caught,
  catchScore,
  coast,
  dotAt,
  holeCenter,
  holeHit,
  newPet,
  onDot,
  petStroke,
  paintCell,
  paintPoints,
  quarterTurns,
  drop,
  grab,
  handOpenness,
  inSync,
  isOverCake,
  mirror,
  newCandles,
  newPinch,
  nextTarget,
  noteIndexForX,
  pinchDistance,
  smooth,
  updatePinch,
  type Landmark,
} from "@/lib/play/logic";
import { finishSession, getAlbum, playStats, recentSessions } from "@/lib/services/play";
import { testDb } from "./helpers";

/** A fake hand: wrist at the bottom, middle knuckle 0.2 above it, fingertips `reach` palms from the wrist. */
function hand(reach: number): Landmark[] {
  const lm: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  lm[0] = { x: 0.5, y: 0.9 };
  lm[9] = { x: 0.5, y: 0.7 };
  for (const t of [8, 12, 16, 20]) lm[t] = { x: 0.5, y: 0.9 - 0.2 * reach };
  return lm;
}

describe("hand maths", () => {
  it("mirrors x only", () => {
    expect(mirror({ x: 0.2, y: 0.3 })).toEqual({ x: 0.8, y: 0.3 });
  });
  it("measures a pinch relative to the frame", () => {
    const lm = hand(1);
    lm[4] = { x: 0.5, y: 0.5 };
    lm[8] = { x: 0.6, y: 0.5 };
    expect(pinchDistance(lm, { w: 640, h: 480 })).toBeCloseTo(0.1, 5);
    expect(pinchDistance([], { w: 640, h: 480 })).toBe(Infinity);
  });
  it("tells a fist from an open palm", () => {
    expect(handOpenness(hand(1.0))).toBe(0);
    expect(handOpenness(hand(2.0))).toBe(1);
    const mid = handOpenness(hand(1.5));
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(0.7);
  });
  it("copes with degenerate input", () => {
    expect(handOpenness([])).toBe(0);
    const flat = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
    expect(handOpenness(flat)).toBe(0);
  });
  it("smooths towards new values", () => {
    expect(smooth(null, 10)).toBe(10);
    expect(smooth(10, 20, 0.5)).toBe(15);
  });
});

describe("pinch hysteresis", () => {
  const feed = (ds: number[]) => {
    let st = newPinch();
    const events: (string | null)[] = [];
    for (const d of ds) {
      const r = updatePinch(st, d);
      st = r.state;
      events.push(r.event);
    }
    return events.filter(Boolean);
  };
  it("starts when close and ends when far", () => {
    // the smoothing filter adds a few frames of lag, so give each state a handful of frames
    const frames = [...Array(3).fill(0.3), ...Array(10).fill(0.01), ...Array(10).fill(0.3)];
    expect(feed(frames)).toEqual(["down", "up"]);
  });
  it("does not flicker between the two thresholds", () => {
    const between = (PINCH_DOWN + PINCH_UP) / 2;
    // start pinched, then hover in the dead zone: still pinched, no extra events
    expect(feed([0.01, 0.01, 0.01, between, between, between])).toEqual(["down"]);
    // start in the dead zone: never counts as a pinch
    expect(feed([between, between, between])).toEqual([]);
  });
});

describe("candles", () => {
  const onCake = { x: CAKE.x + CAKE.w / 2, y: CAKE.y + CAKE.h / 2 };
  it("starts with four candles in the tray", () => {
    const s = newCandles();
    expect(s.tray).toHaveLength(4);
    expect(s.placed).toHaveLength(0);
  });
  it("grabs only when close enough", () => {
    const s = newCandles();
    expect(grab(s, { x: 0.9, y: 0.9 }).held).toBeNull();
    expect(grab(s, { x: s.tray[0]!.x + 0.02, y: s.tray[0]!.y }).held).toBe(1);
  });
  it("sticks a candle on the cake and returns it elsewhere", () => {
    let s = grab(newCandles(), { x: 0.14, y: 0.2 });
    const miss = drop(s, { x: 0.9, y: 0.05 });
    expect(miss.outcome).toBe("returned");
    expect(miss.state.held).toBeNull();
    expect(miss.state.placed).toHaveLength(0);

    s = grab(newCandles(), { x: 0.14, y: 0.2 });
    const hit = drop(s, onCake, () => 0.5);
    expect(hit.outcome).toBe("placed");
    expect(hit.state.placed).toEqual([{ id: 1, x: onCake.x, y: onCake.y, rotation: 0 }]);
  });
  it("won't pick up a candle that is already on the cake", () => {
    let s = grab(newCandles(), { x: 0.14, y: 0.2 });
    s = drop(s, onCake).state;
    expect(grab(s, { x: 0.14, y: 0.2 }).held).toBeNull();
  });
  it("stops at the maximum and ignores drops with nothing held", () => {
    let s = newCandles();
    for (const slot of s.tray) {
      s = grab(s, slot);
      s = drop(s, onCake).state;
    }
    expect(s.placed).toHaveLength(MAX_CANDLES);
    expect(drop(s, onCake).outcome).toBe("nothing");
  });
  it("knows where the cake is", () => {
    expect(isOverCake(onCake)).toBe(true);
    expect(isOverCake({ x: 0, y: 0 })).toBe(false);
  });
});

describe("notes", () => {
  it("maps screen position to a key, clamped at the edges", () => {
    expect(noteIndexForX(0)).toBe(0);
    expect(noteIndexForX(0.999)).toBe(NOTES.length - 1);
    expect(noteIndexForX(1)).toBe(NOTES.length - 1);
    expect(noteIndexForX(-3)).toBe(0);
    expect(noteIndexForX(0.5)).toBe(4);
  });
  it("never repeats the previous target", () => {
    for (let prev = 0; prev < NOTES.length; prev++) {
      for (const r of [0, 0.01, 0.5, 0.99]) {
        const n = nextTarget(prev, () => r);
        expect(n).not.toBe(prev);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThan(NOTES.length);
      }
    }
  });
});

describe("calm breathing", () => {
  it("walks inhale, hold, exhale and loops", () => {
    expect(breathAt(0).phase).toBe("inhale");
    expect(breathAt(3.9).phase).toBe("inhale");
    expect(breathAt(4).phase).toBe("hold");
    expect(breathAt(6).phase).toBe("exhale");
    expect(breathAt(BREATH_CYCLE_SEC).phase).toBe("inhale");
    expect(breathAt(2).progress).toBeCloseTo(0.5);
  });
  it("checks the hand against the breath", () => {
    expect(inSync("inhale", 0.9)).toBe(true);
    expect(inSync("inhale", 0.2)).toBe(false);
    expect(inSync("exhale", 0.1)).toBe(true);
    expect(inSync("exhale", 0.8)).toBe(false);
    expect(inSync("hold", 0)).toBe(true);
    expect(inSync("hold", 1)).toBe(true);
  });
});

describe("rewards", () => {
  it("has a unique key and image for every cat", () => {
    expect(new Set(CATS.map((c) => c.key)).size).toBe(CATS.length);
    expect(new Set(CATS.map((c) => c.src)).size).toBe(CATS.length);
  });
  it("hands out cats you don't have first", () => {
    const have = new Set(CATS.slice(0, CATS.length - 1).map((c) => c.key));
    const pick = pickReward(have, () => 0);
    expect(pick.cat.key).toBe(CATS[CATS.length - 1]!.key);
    expect(pick.isNew).toBe(true);
  });
  it("repeats once you have them all", () => {
    const pick = pickReward(new Set(CATS.map((c) => c.key)), () => 0.5);
    expect(pick.isNew).toBe(false);
    expect(CATS).toContainEqual(pick.cat);
  });
  it("never indexes out of range, even for rng = 0.9999", () => {
    expect(() => pickReward(new Set(), () => 0.999999)).not.toThrow();
    expect(pickCheer(3, () => 0.999999).length).toBeGreaterThan(0);
  });
  it("is gentle when no points were earned", () => {
    expect(pickCheer(0, () => 0)).toMatch(/no points|got away|miss/i);
  });
});

describe("streaks", () => {
  it("counts consecutive days ending today or yesterday", () => {
    expect(currentStreak([], "2026-12-03")).toBe(0);
    expect(currentStreak(["2026-12-03"], "2026-12-03")).toBe(1);
    expect(currentStreak(["2026-12-02", "2026-12-01", "2026-11-30"], "2026-12-03")).toBe(3);
    expect(currentStreak(["2026-12-03", "2026-12-01"], "2026-12-03")).toBe(1);
    expect(currentStreak(["2026-11-28"], "2026-12-03")).toBe(0);
  });
  it("crosses month and year boundaries", () => {
    expect(currentStreak(["2027-01-01", "2026-12-31", "2026-12-30"], "2027-01-01")).toBe(3);
  });
});

describe("play sessions (database)", () => {
  const noon = new Date("2026-12-03T17:00:00Z");

  it("saves a run and gives a cat when points were earned", async () => {
    const db = await testDb();
    const r = await finishSession(db, { activity: "notes", points: 7, durationSec: 30, input: "hand" }, noon, () => 0);
    expect(r.points).toBe(7);
    expect(r.reward?.isNew).toBe(true);
    expect(r.reward?.src).toMatch(/^\/cats\/cat-\d\d\.png$/);
    expect(await playStats(db, noon)).toMatchObject({ sessions: 1, totalPoints: 7, streak: 1, playedToday: true, collected: 1, totalCats: CATS.length });
    expect((await recentSessions(db))[0]).toMatchObject({ activity: "notes", points: 7, input: "hand" });
  });

  it("gives no cat for a zero-point run, but still records it", async () => {
    const db = await testDb();
    const r = await finishSession(db, { activity: "candles", points: 0, durationSec: 30, input: "pointer" }, noon);
    expect(r.reward).toBeNull();
    expect(r.cheer).toMatch(/./);
    expect((await playStats(db, noon)).sessions).toBe(1);
    expect((await playStats(db, noon)).collected).toBe(0);
  });

  it("caps points at what an honest run can score", async () => {
    const db = await testDb();
    expect((await finishSession(db, { activity: "candles", points: 9999, durationSec: 30, input: "hand" }, noon)).points).toBe(ACTIVITIES.candles.maxPoints);
  });

  it("fills the album without repeats, then repeats and counts wins", async () => {
    const db = await testDb();
    const seen = new Set<string>();
    for (let i = 0; i < CATS.length; i++) {
      const r = await finishSession(db, { activity: "notes", points: 1, durationSec: 30, input: "hand" }, noon);
      expect(r.reward?.isNew).toBe(true);
      seen.add(r.reward!.key);
    }
    expect(seen.size).toBe(CATS.length);
    expect((await getAlbum(db)).every((c) => c.collected && c.timesWon === 1)).toBe(true);
    const again = await finishSession(db, { activity: "notes", points: 1, durationSec: 30, input: "hand" }, noon);
    expect(again.reward?.isNew).toBe(false);
    expect((await getAlbum(db)).find((c) => c.key === again.reward!.key)?.timesWon).toBe(2);
  });

  it("rejects nonsense input", async () => {
    const db = await testDb();
    await expect(finishSession(db, { activity: "nope" as never, points: 1, durationSec: 30, input: "hand" })).rejects.toThrow();
    await expect(finishSession(db, { activity: "notes", points: -1, durationSec: 30, input: "hand" })).rejects.toThrow();
    await expect(finishSession(db, { activity: "notes", points: 1.5, durationSec: 30, input: "hand" })).rejects.toThrow();
    await expect(finishSession(db, { activity: "notes", points: 1, durationSec: 0, input: "hand" })).rejects.toThrow();
    await expect(finishSession(db, { activity: "notes", points: 1, durationSec: 30, input: "telepathy" as never })).rejects.toThrow();
    expect((await playStats(db)).sessions).toBe(0);
  });

  it("tracks bests and streaks across days", async () => {
    const db = await testDb();
    await finishSession(db, { activity: "notes", points: 4, durationSec: 30, input: "hand" }, new Date("2026-12-01T17:00:00Z"));
    await finishSession(db, { activity: "notes", points: 9, durationSec: 30, input: "hand" }, new Date("2026-12-02T17:00:00Z"));
    const stats = await playStats(db, noon);
    expect(stats.best.notes).toBe(9);
    expect(stats.best.calm).toBe(0);
    expect(stats.streak).toBe(2);
    expect(stats.playedToday).toBe(false);
  });
});

describe("more games", () => {
  it("counts quarter turns in either direction", () => {
    expect(quarterTurns(0)).toBe(0);
    expect(quarterTurns(Math.PI / 2 - 0.01)).toBe(0);
    expect(quarterTurns(-Math.PI)).toBe(2);
  });

  it("coasts to a stop", () => {
    let v = 6;
    for (let i = 0; i < 300; i++) v = coast(v, 1 / 60);
    expect(v).toBe(0);
    expect(coast(6, 0.1)).toBeLessThan(6);
  });

  it("pokes bubbles inside their radius only, and small ones pay double", () => {
    const b = { x: 0.5, y: 0.5, r: 24, vy: 0.1, hue: 0 };
    expect(bubbleHit(b, { x: 0.5, y: 0.5 })).toBe(true);
    expect(bubbleHit(b, { x: 0.5 + 40 / 800, y: 0.5 })).toBe(false);
    expect(bubbleValue(b)).toBe(2);
    expect(bubbleValue({ ...b, r: 50 })).toBe(1);
  });

  it("catches only at basket height and reach", () => {
    expect(caught({ x: 0.5, y: 0.88, vy: 0.3, kind: "fish" }, 0.55)).toBe(true);
    expect(caught({ x: 0.5, y: 0.88, vy: 0.3, kind: "fish" }, 0.8)).toBe(false);
    expect(caught({ x: 0.5, y: 0.4, vy: 0.3, kind: "fish" }, 0.5)).toBe(false);
    expect(catchScore("fish")).toBe(1);
    expect(catchScore("sock")).toBe(-2);
  });

  it("maps points to paper patches", () => {
    expect(paintCell({ x: 0, y: 0 })).toBe(0);
    expect(paintCell({ x: 0.999, y: 0.999 })).toBe(PAINT_COLS * PAINT_ROWS - 1);
    expect(paintCell({ x: 1.2, y: 0.5 })).toBeNull();
    expect(paintPoints(7)).toBe(1);
  });

  it("saves a cake round and caps its points", async () => {
    const db = await testDb();
    const r = await finishSession(db, { activity: "cake", points: 9999, durationSec: 30, input: "pointer" }, new Date("2026-03-02T15:00:00Z"));
    expect(r.points).toBe(ACTIVITIES.cake.maxPoints);
    await expect(finishSession(db, { activity: "nope" as never, points: 1, durationSec: 5, input: "hand" })).rejects.toThrow();
  });

  it("migrated an old play_sessions table without losing rows", async () => {
    const db = await testDb();
    expect(await db.prepare("SELECT COUNT(*) AS n FROM play_sessions").get()).toEqual({ n: 0 });
    await db.prepare("INSERT INTO play_sessions (activity, points, duration_sec, input, played_on, played_at) VALUES ('paint',3,40,'hand','2026-03-02','2026-03-02T15:00:00Z')").run();
    expect(await db.prepare("SELECT activity FROM play_sessions").get()).toEqual({ activity: "paint" });
  });
});

describe("mice, laser and pet", () => {
  it("every activity can be saved (guards against schema/key drift)", async () => {
    const db = await testDb();
    for (const k of ACTIVITY_KEYS) {
      await expect(finishSession(db, { activity: k, points: 1, durationSec: 10, input: "pointer" })).resolves.toBeDefined();
    }
  });

  it("hits holes only near their centre", () => {
    expect(HOLES).toBe(9);
    expect(holeHit(4, holeCenter(4))).toBe(true);
    expect(holeHit(4, holeCenter(0))).toBe(false);
  });

  it("the laser dot stays on the page and is hit within its radius", () => {
    for (let t = 0; t < 60; t += 0.5) {
      const d = dotAt(t);
      expect(d.x).toBeGreaterThan(0);
      expect(d.x).toBeLessThan(1);
      expect(d.y).toBeGreaterThan(0);
      expect(d.y).toBeLessThan(1);
    }
    expect(onDot({ x: 0.5, y: 0.5 }, { x: 0.52, y: 0.5 })).toBe(true);
    expect(onDot({ x: 0.5, y: 0.5 }, { x: 0.7, y: 0.5 })).toBe(false);
  });

  it("counts a petting stroke only after a long enough sweep and a reversal", () => {
    let s = newPet();
    let strokes = 0;
    const xs = [0.2, 0.3, 0.4, 0.5, 0.6, 0.5, 0.4, 0.3, 0.2, 0.3];
    for (const x of xs) {
      const r = petStroke(s, x);
      s = r.state;
      if (r.stroke) strokes++;
    }
    expect(strokes).toBe(2);
    // jitter does not count
    let j = newPet();
    let n = 0;
    for (const x of [0.5, 0.51, 0.5, 0.51, 0.5, 0.51]) {
      const r = petStroke(j, x);
      j = r.state;
      if (r.stroke) n++;
    }
    expect(n).toBe(0);
  });
});

describe("tower, globe, copycat", () => {
  it("trims a block to the overlap and drops the rest", () => {
    const r = trimBlock(0, 3, 1, 3)!;
    expect(r.perfect).toBe(false);
    expect(r.width).toBeCloseTo(2);
    expect(r.center).toBeCloseTo(0.5);
    expect(r.cut).toEqual({ center: 2, width: 1 });
    const left = trimBlock(0, 3, -1, 3)!;
    expect(left.cut!.center).toBeCloseTo(-2);
  });

  it("keeps full size on a near-perfect drop and ends on a miss", () => {
    expect(trimBlock(0, 3, 0.05, 3)).toEqual({ center: 0, width: 3, perfect: true });
    expect(trimBlock(0, 3, 3.2, 3)).toBeNull();
  });

  it("slides back and forth within range", () => {
    expect(slide(0, 3)).toBeCloseTo(-3);
    expect(slide(6, 3)).toBeCloseTo(3);
    expect(slide(12, 3)).toBeCloseTo(-3);
    for (let p = 0; p < 40; p += 0.7) expect(Math.abs(slide(p, 3))).toBeLessThanOrEqual(3);
  });

  it("only real shaking earns energy", () => {
    expect(cursorSpeed({ x: 0, y: 0 }, { x: 0.1, y: 0 }, 0.1)).toBeCloseTo(1);
    expect(shakeEnergy(0.2, 1)).toBe(0);
    expect(shakeEnergy(10, 1)).toBe(4);
    expect(shakePoints(10)).toBe(15);
  });

  it("maps the four copycat pads and extends the pattern", () => {
    expect(padAt({ x: 0.2, y: 0.2 })).toBe(0);
    expect(padAt({ x: 0.8, y: 0.2 })).toBe(1);
    expect(padAt({ x: 0.2, y: 0.8 })).toBe(2);
    expect(padAt({ x: 0.8, y: 0.8 })).toBe(3);
    expect(padAt({ x: 0.5, y: 0.5 })).toBeNull();
    const s = extendSequence(extendSequence([], () => 0), () => 0.99);
    expect(s).toEqual([0, PAD_COUNT - 1]);
  });
});
