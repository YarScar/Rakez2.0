"use client";

import { useCallback, useRef, useState } from "react";
import { bubbleHit, bubbleValue, mirror, smoothPt, type Floater, type Landmark, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

interface Pop {
  x: number;
  y: number;
  born: number;
  hue: number;
  text: string;
}

export function Bubbles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const bubbles = useRef<Floater[]>([]);
  const pops = useRef<Pop[]>([]);
  const nextSpawn = useRef(0);
  const lastT = useRef(0);
  const score = useRef(0);
  const cursor = useRef<Pt | null>(null);
  const hand = useRef<Landmark[] | null>(null);
  const [shown, setShown] = useState(0);
  const { run, phaseRef } = useRun("bubbles", () => score.current);

  const blip = useCallback((pitch: number) => {
    const ctx = audio.current;
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(pitch, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.8, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  }, []);

  const poke = useCallback(
    (p: Pt, nowMs: number) => {
      if (phaseRef.current !== "playing") return;
      const keep: Floater[] = [];
      let gained = 0;
      for (const b of bubbles.current) {
        if (bubbleHit(b, p)) {
          const v = bubbleValue(b);
          gained += v;
          pops.current.push({ x: b.x * STAGE_W, y: b.y * STAGE_H, born: nowMs, hue: b.hue, text: `+${v}` });
          blip(380 + (60 - b.r) * 6);
        } else keep.push(b);
      }
      if (gained) {
        bubbles.current = keep;
        score.current += gained;
        setShown(score.current);
      }
    },
    [blip, phaseRef],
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
      poke(p, performance.now());
    },
    [poke, phaseRef],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    audio.current ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    void audio.current.resume();
    bubbles.current = [];
    pops.current = [];
    score.current = 0;
    cursor.current = null;
    nextSpawn.current = 0;
    lastT.current = performance.now();
    setShown(0);
    run.begin(m);
  };

  const pointerOk = run.phase === "playing" && run.mode === "pointer";
  const toStage = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  useStageLoop(canvasRef, true, (ctx, c, nowMs) => {
    const dt = Math.min(0.05, (nowMs - lastT.current) / 1000 || 0.016);
    lastT.current = nowMs;
    const playing = run.phase === "playing";

    if (playing) {
      if (nowMs >= nextSpawn.current) {
        nextSpawn.current = nowMs + 380 + Math.random() * 380;
        bubbles.current.push({ x: 0.06 + Math.random() * 0.88, y: 1.08, r: 22 + Math.random() * 40, vy: 0.1 + Math.random() * 0.12, hue: Math.floor(Math.random() * 5) });
      }
      bubbles.current = bubbles.current
        .map((b) => ({ ...b, y: b.y - b.vy * dt, x: b.x + Math.sin(nowMs / 700 + b.hue * 2 + b.r) * 0.0004 }))
        .filter((b) => b.y > -0.12);
    }

    paper(ctx, c);
    if (run.mode === "hand" && playing) drawVideoGhost(ctx, videoRef.current);
    const palette = [c.pink, c.butter, c.mint, c.sky, c.lav];
    for (const b of bubbles.current) {
      const x = b.x * STAGE_W;
      const y = b.y * STAGE_H;
      ctx.fillStyle = palette[b.hue % 5]!;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(x, y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // a little shine
      ctx.strokeStyle = "#ffe3f1";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(x, y, b.r * 0.66, Math.PI * 1.12, Math.PI * 1.45);
      ctx.stroke();
    }
    pops.current = pops.current.filter((p) => nowMs - p.born < 600);
    for (const p of pops.current) {
      const t = (nowMs - p.born) / 600;
      ctx.fillStyle = c.ink;
      ctx.globalAlpha = 1 - t;
      ctx.textAlign = "center";
      ctx.font = "700 34px 'Caveat Variable', cursive";
      ctx.fillText(p.text, p.x, p.y - t * 50);
      ctx.strokeStyle = palette[p.hue % 5]!;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 20 + t * 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (cursor.current && playing) drawCursor(ctx, cursor.current, c, false);
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="bubbles"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "popped", value: shown }]}
      caption="Small bubbles are worth two."
      canvasProps={{
        onPointerDown: (e) => {
          if (!pointerOk) return;
          const p = toStage(e);
          cursor.current = p;
          poke(p, performance.now());
        },
        onPointerMove: (e) => {
          if (!pointerOk) return;
          const p = toStage(e);
          cursor.current = p;
          poke(p, performance.now());
        },
        onPointerLeave: () => {
          if (pointerOk) cursor.current = null;
        },
      }}
    />
  );
}
