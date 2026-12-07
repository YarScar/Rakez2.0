"use client";

import { useCallback, useRef, useState } from "react";
import { HOLES, holeCenter, holeHit, mirror, smoothPt, type Landmark, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { drawSticker } from "./stickerCanvas";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

interface Peek {
  hole: number;
  until: number;
  hit: boolean;
}

export function Mice() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const peeks = useRef<Peek[]>([]);
  const nextSpawn = useRef(0);
  const score = useRef(0);
  const cursor = useRef<Pt | null>(null);
  const hand = useRef<Landmark[] | null>(null);
  const [shown, setShown] = useState(0);
  const { run, phaseRef } = useRun("mice", () => score.current);

  const boop = useCallback(() => {
    const ctx = audio.current;
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(240, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  }, []);

  const tryHit = useCallback(
    (p: Pt, nowMs: number) => {
      if (phaseRef.current !== "playing") return;
      let gained = 0;
      peeks.current = peeks.current.map((k) => {
        if (!k.hit && k.until > nowMs && holeHit(k.hole, p)) {
          gained += 1;
          return { ...k, hit: true, until: nowMs + 350 };
        }
        return k;
      });
      if (gained) {
        score.current += gained;
        setShown(score.current);
        boop();
      }
    },
    [boop, phaseRef],
  );

  const onFrame = useCallback(
    (lm: Landmark[] | null) => {
      hand.current = lm;
      if (!lm || phaseRef.current !== "playing") {
        cursor.current = null;
        return;
      }
      const p = smoothPt(cursor.current, mirror(lm[8]!), 0.6);
      cursor.current = p;
      tryHit(p, performance.now());
    },
    [tryHit, phaseRef],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    audio.current ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    void audio.current.resume();
    peeks.current = [];
    score.current = 0;
    cursor.current = null;
    nextSpawn.current = 0;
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
    if (playing) {
      peeks.current = peeks.current.filter((k) => k.until > nowMs);
      if (nowMs >= nextSpawn.current) {
        nextSpawn.current = nowMs + 550 + Math.random() * 500;
        const busy = new Set(peeks.current.map((k) => k.hole));
        const free = Array.from({ length: HOLES }, (_, i) => i).filter((i) => !busy.has(i));
        if (free.length) peeks.current.push({ hole: free[Math.floor(Math.random() * free.length)]!, until: nowMs + 1000 + Math.random() * 600, hit: false });
      }
    }

    paper(ctx, c);
    if (run.mode === "hand" && playing) drawVideoGhost(ctx, videoRef.current);
    for (let i = 0; i < HOLES; i++) {
      const h = holeCenter(i);
      const x = h.x * STAGE_W;
      const y = h.y * STAGE_H;
      ctx.fillStyle = c.ink;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.ellipse(x, y + 26, 70, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      const k = peeks.current.find((p) => p.hole === i);
      if (k) {
        const rise = k.hit ? 0.5 : Math.min(1, (k.until - nowMs) / 250, 1);
        drawSticker(ctx, k.hit ? "dizzy" : "mouse", x, y - Math.max(0, rise) * 34, 84);
      }
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y + 26, 70, 26, 0, 0, Math.PI);
      ctx.stroke();
    }
    if (cursor.current && playing) drawCursor(ctx, cursor.current, c, false);
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="mice"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "boops", value: shown }]}
      caption="They only stay up for a second or so."
      canvasProps={{
        onPointerDown: (e) => {
          if (!pointerOk) return;
          const p = toStage(e);
          cursor.current = p;
          tryHit(p, performance.now());
        },
        onPointerMove: (e) => {
          if (pointerOk) cursor.current = toStage(e);
        },
      }}
    />
  );
}
