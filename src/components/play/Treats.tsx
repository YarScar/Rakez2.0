"use client";

import { useCallback, useRef, useState } from "react";
import { caught, catchScore, clamp01, mirror, smooth, type Falling, type Landmark } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawHand, drawVideoGhost, paper, roundRect, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { drawSticker } from "./stickerCanvas";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

interface Note {
  x: number;
  y: number;
  born: number;
  text: string;
}

export function Treats() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const items = useRef<Falling[]>([]);
  const notes = useRef<Note[]>([]);
  const catX = useRef(0.5);
  const target = useRef<number | null>(null);
  const nextSpawn = useRef(0);
  const lastT = useRef(0);
  const score = useRef(0);
  const hand = useRef<Landmark[] | null>(null);
  const [shown, setShown] = useState(0);
  const { run } = useRun("treats", () => score.current);

  const tone = useCallback((freq: number, type: OscillatorType = "triangle") => {
    const ctx = audio.current;
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
  }, []);

  const onFrame = useCallback((lm: Landmark[] | null) => {
    hand.current = lm;
    target.current = lm ? mirror(lm[8]!).x : null;
  }, []);
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    audio.current ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    void audio.current.resume();
    items.current = [];
    notes.current = [];
    score.current = 0;
    catX.current = 0.5;
    target.current = null;
    nextSpawn.current = 0;
    lastT.current = performance.now();
    setShown(0);
    run.begin(m);
  };

  const pointerOk = run.phase === "playing" && run.mode === "pointer";
  const xOf = (e: React.PointerEvent<HTMLCanvasElement>) => clamp01((e.clientX - e.currentTarget.getBoundingClientRect().left) / e.currentTarget.getBoundingClientRect().width);

  useStageLoop(canvasRef, true, (ctx, c, nowMs) => {
    const dt = Math.min(0.05, (nowMs - lastT.current) / 1000 || 0.016);
    lastT.current = nowMs;
    const playing = run.phase === "playing";

    if (playing) {
      if (target.current !== null) catX.current = smooth(catX.current, target.current, 0.35);
      if (nowMs >= nextSpawn.current) {
        nextSpawn.current = nowMs + 450 + Math.random() * 350;
        items.current.push({ x: 0.08 + Math.random() * 0.84, y: -0.06, vy: 0.3 + Math.random() * 0.2, kind: Math.random() < 0.22 ? "sock" : "fish" });
      }
      const rest: Falling[] = [];
      for (const it of items.current) {
        it.y += it.vy * dt;
        if (caught(it, catX.current)) {
          const v = catchScore(it.kind);
          score.current = Math.max(0, score.current + v);
          setShown(score.current);
          notes.current.push({ x: it.x * STAGE_W, y: it.y * STAGE_H, born: nowMs, text: v > 0 ? `+${v}` : `${v}` });
          tone(v > 0 ? 660 : 160, v > 0 ? "triangle" : "sawtooth");
        } else if (it.y < 1.1) rest.push(it);
      }
      items.current = rest;
    }

    paper(ctx, c);
    if (run.mode === "hand" && playing) drawVideoGhost(ctx, videoRef.current);

    // the floor
    ctx.fillStyle = c.mint;
    ctx.globalAlpha = 0.6;
    ctx.fillRect(0, STAGE_H * 0.97, STAGE_W, STAGE_H * 0.03);
    ctx.globalAlpha = 1;

    for (const it of items.current) drawSticker(ctx, it.kind === "fish" ? "fish" : "sock", it.x * STAGE_W, it.y * STAGE_H, 54);

    // the cat in its basket
    const cx = catX.current * STAGE_W;
    const cy = STAGE_H * 0.9;
    ctx.fillStyle = c.butter;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 3.5;
    roundRect(ctx, cx - 70, cy - 8, 140, 50, 18);
    ctx.fill();
    ctx.stroke();
    drawSticker(ctx, "cat", cx, cy - 20, 84);

    notes.current = notes.current.filter((n) => nowMs - n.born < 700);
    for (const n of notes.current) {
      const t = (nowMs - n.born) / 700;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = c.ink;
      ctx.font = "700 36px 'Caveat Variable', cursive";
      ctx.fillText(n.text, n.x, n.y - t * 50);
      ctx.globalAlpha = 1;
    }
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="treats"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "fish", value: shown }]}
      caption="Fish are +1. Socks are −2, so let them fall."
      canvasProps={{
        onPointerDown: (e) => {
          if (pointerOk) target.current = xOf(e);
        },
        onPointerMove: (e) => {
          if (pointerOk) target.current = xOf(e);
        },
      }}
    />
  );
}
