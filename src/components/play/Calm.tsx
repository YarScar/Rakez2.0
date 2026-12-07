"use client";

import { useCallback, useRef, useState } from "react";
import { BREATH_CYCLE_SEC, breathAt, handOpenness, inSync, type BreathPhase, type Landmark } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawHand, drawVideoGhost, paper, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

const WORDS: Record<BreathPhase, string> = { inhale: "breathe in", hold: "hold", exhale: "breathe out" };

export function Calm() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const t0 = useRef(0);
  const openness = useRef<number | null>(null);
  const holding = useRef(false);
  const points = useRef(0);
  const hand = useRef<Landmark[] | null>(null);
  const [shown, setShown] = useState(0);

  const onSecond = useCallback((elapsed: number) => {
    // judge the second that just ended, at its midpoint
    const { phase } = breathAt(elapsed - 0.5);
    if (openness.current !== null && inSync(phase, openness.current)) {
      points.current += 1;
      setShown(points.current);
    }
  }, []);
  const { run } = useRun("calm", () => points.current, onSecond);
  const mode = run.mode;

  const onFrame = useCallback((lm: Landmark[] | null) => {
    hand.current = lm;
    openness.current = lm ? handOpenness(lm) : null;
  }, []);
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    points.current = 0;
    holding.current = false;
    openness.current = m === "pointer" ? 0 : null;
    t0.current = performance.now();
    setShown(0);
    run.begin(m);
  };

  const pointerOk = run.phase === "playing" && mode === "pointer";
  const setHold = (down: boolean) => {
    if (!pointerOk) return;
    holding.current = down;
    openness.current = down ? 1 : 0;
  };

  useStageLoop(canvasRef, true, (ctx, c, nowMs) => {
    paper(ctx, c);
    const playing = run.phase === "playing";
    if (playing && mode === "hand") drawVideoGhost(ctx, videoRef.current);
    const elapsed = playing ? (nowMs - t0.current) / 1000 : 0;
    const { phase, progress } = playing ? breathAt(elapsed) : { phase: "inhale" as BreathPhase, progress: 0 };
    const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
    const size = phase === "inhale" ? ease(progress) : phase === "hold" ? 1 : 1 - ease(progress);
    const base = 70;
    const r = base + size * 95;
    const cx = STAGE_W / 2;
    const cy = STAGE_H / 2 - 10;
    const ok = playing && openness.current !== null && inSync(phase, openness.current);

    // soft rings that follow the breath
    for (let i = 3; i >= 1; i--) {
      ctx.fillStyle = i % 2 ? c.sky : c.lav;
      ctx.globalAlpha = 0.28;
      ctx.beginPath();
      ctx.arc(cx, cy, r + i * 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = ok ? c.mint : c.pink;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // a sleepy cat face in the circle
    ctx.fillStyle = c.ink;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.strokeStyle = c.ink;
    const ey = cy - 8;
    ctx.beginPath();
    ctx.arc(cx - 30, ey, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.arc(cx + 30, ey, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 12);
    ctx.quadraticCurveTo(cx, cy + 22, cx + 8, cy + 12);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.font = "600 44px 'Caveat Variable', cursive";
    ctx.fillText(playing ? WORDS[phase] : "ready when you are", cx, STAGE_H - 70);
    if (playing) {
      ctx.font = "600 26px 'Caveat Variable', cursive";
      ctx.globalAlpha = 0.75;
      ctx.fillText(ok ? "in sync" : phase === "inhale" ? "open your hand" : phase === "exhale" ? "soften your hand" : "rest", cx, STAGE_H - 34);
      ctx.globalAlpha = 1;
    }
    if (hand.current && mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="calm"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "calm points", value: shown }]}
      caption={`One breath takes ${BREATH_CYCLE_SEC} seconds. Every second you match it earns a point.`}
      canvasProps={{
        onPointerDown: (e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setHold(true);
        },
        onPointerUp: () => setHold(false),
        onPointerCancel: () => setHold(false),
      }}
    />
  );
}
