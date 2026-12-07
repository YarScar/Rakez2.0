import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import { ACTIVITIES, ACTIVITY_KEYS, CATS, currentStreak, pickCheer, pickReward, type ActivityKey, type CatReward } from "@/lib/domain/play";
import { today as todayFor } from "./settings";

const sessionInput = z.object({
  activity: z.enum(ACTIVITY_KEYS as [ActivityKey, ...ActivityKey[]]),
  points: z.number().int().min(0),
  durationSec: z.number().int().min(1).max(3600),
  input: z.enum(["hand", "pointer"]),
});
export type SessionInput = z.input<typeof sessionInput>;

export interface SessionResult {
  sessionId: number;
  points: number;
  cheer: string;
  reward: (CatReward & { isNew: boolean }) | null;
}

/**
 * Saves one finished run. Points are capped at what an honest run could earn, and a cat is
 * handed out only when points were earned (like the original Rakez rule).
 */
export async function finishSession(db: DB, raw: SessionInput, now: Date = new Date(), rng: () => number = Math.random): Promise<SessionResult> {
  const input = sessionInput.parse(raw);
  const points = Math.min(input.points, ACTIVITIES[input.activity].maxPoints);
  const playedOn = await todayFor(db, now);
  const at = nowIso();

  return db.transaction(async () => {
    let reward: SessionResult["reward"] = null;
    if (points > 0) {
      const collected = new Set(((await db.prepare("SELECT reward_key FROM cat_collection").all()) as { reward_key: string }[]).map((r) => r.reward_key));
      const pick = pickReward(collected, rng);
      await db.prepare(
        `INSERT INTO cat_collection (reward_key, first_won_at, times_won) VALUES (?, ?, 1)
         ON CONFLICT(reward_key) DO UPDATE SET times_won = cat_collection.times_won + 1`,
      ).run(pick.cat.key, at);
      reward = { ...pick.cat, isNew: pick.isNew };
    }
    const info = await db
      .prepare("INSERT INTO play_sessions (activity, points, duration_sec, input, played_on, played_at, reward_key) VALUES (?,?,?,?,?,?,?)")
      .run(input.activity, points, input.durationSec, input.input, playedOn, at, reward?.key ?? null);
    return { sessionId: Number(info.lastInsertRowid), points, cheer: pickCheer(points, rng), reward };
  })();
}

export interface PlayStats {
  sessions: number;
  totalPoints: number;
  streak: number;
  playedToday: boolean;
  best: Record<ActivityKey, number>;
  collected: number;
  totalCats: number;
}

export async function playStats(db: DB, now: Date = new Date()): Promise<PlayStats> {
  const today = await todayFor(db, now);
  const totals = (await db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(points), 0) AS pts FROM play_sessions").get()) as { n: number; pts: number };
  const days = ((await db.prepare("SELECT DISTINCT played_on AS d FROM play_sessions").all()) as { d: string }[]).map((r) => r.d);
  const best = Object.fromEntries(ACTIVITY_KEYS.map((k) => [k, 0])) as Record<ActivityKey, number>;
  for (const r of (await db.prepare("SELECT activity, MAX(points) AS m FROM play_sessions GROUP BY activity").all()) as { activity: ActivityKey; m: number }[]) {
    best[r.activity] = r.m;
  }
  const collected = ((await db.prepare("SELECT COUNT(*) AS n FROM cat_collection").get()) as { n: number }).n;
  return {
    sessions: totals.n,
    totalPoints: totals.pts,
    streak: currentStreak(days, today),
    playedToday: days.includes(today),
    best,
    collected,
    totalCats: CATS.length,
  };
}

export interface AlbumEntry extends CatReward {
  collected: boolean;
  timesWon: number;
  firstWonAt: string | null;
}

export async function getAlbum(db: DB): Promise<AlbumEntry[]> {
  const rows = new Map(
    ((await db.prepare("SELECT reward_key, first_won_at, times_won FROM cat_collection").all()) as { reward_key: string; first_won_at: string; times_won: number }[]).map((r) => [r.reward_key, r]),
  );
  return CATS.map((c) => {
    const r = rows.get(c.key);
    return { ...c, collected: Boolean(r), timesWon: r?.times_won ?? 0, firstWonAt: r?.first_won_at ?? null };
  });
}

export async function recentSessions(db: DB, limit = 6) {
  return (await db
    .prepare("SELECT id, activity, points, duration_sec AS durationSec, input, played_on AS playedOn, reward_key AS rewardKey FROM play_sessions ORDER BY id DESC LIMIT ?")
    .all(limit)) as { id: number; activity: ActivityKey; points: number; durationSec: number; input: "hand" | "pointer"; playedOn: string; rewardKey: string | null }[];
}
