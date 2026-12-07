"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { finishPlayAction } from "@/app/play/actions";
import { ACTIVITIES, type ActivityKey } from "@/lib/domain/play";
import type { SessionResult } from "@/lib/services/play";

export type RunPhase = "ready" | "playing" | "saving" | "done";
export type InputMode = "hand" | "pointer";

/**
 * Owns the clock and the save-at-the-end for one run of a game. The game itself reports
 * its score through `getPoints`, read once when the run ends.
 */
export function useRun(activity: ActivityKey, getPoints: () => number, onSecond?: (elapsedSec: number) => void) {
  const seconds = ACTIVITIES[activity].seconds;
  const [phase, setPhase] = useState<RunPhase>("ready");
  const [timeLeft, setTimeLeft] = useState(seconds);
  const [mode, setMode] = useState<InputMode>("pointer");
  const [result, setResult] = useState<SessionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const startedAt = useRef(0);
  const phaseRef = useRef<RunPhase>("ready");
  const modeRef = useRef<InputMode>("pointer");
  const pointsRef = useRef(getPoints);
  const secondRef = useRef(onSecond);
  useEffect(() => {
    pointsRef.current = getPoints;
    secondRef.current = onSecond;
  });

  const go = (p: RunPhase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const finish = useCallback(async () => {
    if (phaseRef.current !== "playing") return;
    go("saving");
    const elapsed = Math.max(1, Math.min(3600, Math.round((performance.now() - startedAt.current) / 1000)));
    const res = await finishPlayAction({ activity, points: Math.max(0, Math.round(pointsRef.current())), durationSec: elapsed, input: modeRef.current });
    if (res.ok) {
      setResult(res.result);
      setError(null);
    } else {
      setError(res.error);
    }
    go("done");
  }, [activity]);

  const begin = useCallback((m: InputMode) => {
    modeRef.current = m;
    setMode(m);
    setResult(null);
    setError(null);
    setTimeLeft(seconds);
    startedAt.current = performance.now();
    go("playing");
  }, [seconds]);

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
    setTimeLeft(seconds);
    go("ready");
  }, [seconds]);

  useEffect(() => {
    if (phase !== "playing") return;
    const id = setInterval(() => {
      const elapsed = Math.round((performance.now() - startedAt.current) / 1000);
      secondRef.current?.(elapsed);
      const left = Math.max(0, seconds - elapsed);
      setTimeLeft(left);
      if (left === 0) void finish();
    }, 1000);
    return () => clearInterval(id);
  }, [phase, seconds, finish]);

  // phaseRef is returned beside (not inside) the state so render code never touches a ref by accident
  return { run: { phase, timeLeft, mode, result, error, begin, finish, reset }, phaseRef };
}
