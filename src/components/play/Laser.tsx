"use client";

import { useCallback, useRef, useState } from "react";
import { dotAt, mirror, onDot, smoothPt, type Landmark, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, toPx, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

const TICK_MS = 250; // every quarter second on the dot is one point

export function Laser() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const t0 = useRef(0);
  const lastTick = useRef(0);
  const score = useRef(0);
  const cursor = useRef<Pt | null>(null);
  const hand = useRef<Landmark[] | null>(null);
  const trail = useRef<Pt[]>([]);
  const [shown, setShown] = useState(0);
  const { run, phaseRef } = useRun("laser", () => score.current);

  const onFrame = useCallback(
    (lm: Landmark[] | null) => {
      hand.current = lm;
      if (!lm || phaseRef.current !== "playing") {
        cursor.current = null;
        return;
      }
      cursor.current = smoothPt(cursor.current, mirror(lm[8]!), 0.6);
    },
    [phaseRef],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    score.current = 0;
    cursor.current = null;
    trail.current = [];
    t0.current = performance.now();
    lastTick.current = t0.current;
    setShown(0);
    run.begin(m);
  };

  const pointerOk = run.phase === "playing" && run.mode === "pointer";
  const toStage = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  useStageLoop(canvasRef, true, (ctx, c, nowMs) => {
    const playing = run.phase === "playing";
    const speedUp = playing ? 1 + (nowMs - t0.current) / 60000 : 1; // gets a touch faster as you go
    const dot = dotAt(playing ? ((nowMs - t0.current) / 1000) * speedUp : 0);
    const on = playing && cursor.current !== null && onDot(dot, cursor.current);
    if (playing && nowMs - lastTick.current >= TICK_MS) {
      lastTick.current = nowMs;
      if (on) {
        score.current += 1;
        setShown(score.current);
      }
    }
    trail.current = [...trail.current, dot].slice(-24);

    paper(ctx, c);
    if (run.mode === "hand" && playing) drawVideoGhost(ctx, videoRef.current);

    // glowing tail
    trail.current.forEach((p, i) => {
      const { x, y } = toPx(p);
      ctx.globalAlpha = (i / trail.current.length) * 0.35;
      ctx.fillStyle = "#ff4d5e";
      ctx.beginPath();
      ctx.arc(x, y, 6 + (i / trail.current.length) * 8, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    const d = toPx(dot);
    ctx.fillStyle = on ? c.mint : "#ff4d5e";
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(d.x, d.y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = on ? c.mint : "#ff4d5e";
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.arc(d.x, d.y, 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (cursor.current && playing) drawCursor(ctx, cursor.current, c, on);
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="laser"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "on the dot", value: shown }]}
      caption="The ring turns green while you've got it. It speeds up a little as you go."
      canvasProps={{
        onPointerDown: (e) => {
          if (pointerOk) cursor.current = toStage(e);
        },
        onPointerMove: (e) => {
          if (pointerOk) cursor.current = toStage(e);
        },
      }}
    />
  );
}
