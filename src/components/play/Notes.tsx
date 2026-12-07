"use client";

import { useCallback, useRef, useState } from "react";
import { NOTES, mirror, nextTarget, noteIndexForX, type Landmark } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawHand, drawVideoGhost, paper, roundRect, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { drawSticker } from "./stickerCanvas";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

export function Notes() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const lastPlayed = useRef(0);
  const activeKey = useRef<number | null>(null);
  const target = useRef<number | null>(null);
  const matched = useRef(false);
  const flashUntil = useRef(0);
  const score = useRef(0);
  const hand = useRef<Landmark[] | null>(null);
  const [shown, setShown] = useState({ score: 0, target: "–" });
  const { run, phaseRef } = useRun("notes", () => score.current);

  const sound = useCallback((freq: number) => {
    const ctx = audio.current;
    const now = performance.now();
    if (!ctx || now - lastPlayed.current < 120) return;
    lastPlayed.current = now;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.25, ctx.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  }, []);

  const pointAt = useCallback(
    (x: number | null) => {
      if (phaseRef.current !== "playing") return;
      if (x === null) {
        activeKey.current = null;
        return;
      }
      const idx = noteIndexForX(x);
      if (idx !== activeKey.current) {
        activeKey.current = idx;
        sound(NOTES[idx]!.freq);
      }
      if (idx === target.current && !matched.current) {
        matched.current = true;
        score.current += 1;
        flashUntil.current = performance.now() + 450;
        setTimeout(() => {
          if (phaseRef.current !== "playing") return;
          target.current = nextTarget(target.current);
          matched.current = false;
          setShown({ score: score.current, target: NOTES[target.current]!.name });
        }, 450);
        setShown((s) => ({ ...s, score: score.current }));
      }
    },
    [sound, phaseRef],
  );

  const onFrame = useCallback(
    (lm: Landmark[] | null) => {
      hand.current = lm;
      pointAt(lm ? mirror(lm[8]!).x : null);
    },
    [pointAt],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    audio.current ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    void audio.current.resume();
    score.current = 0;
    matched.current = false;
    activeKey.current = null;
    target.current = nextTarget(null);
    setShown({ score: 0, target: NOTES[target.current]!.name });
    run.begin(m);
  };

  const pointerOk = run.phase === "playing" && run.mode === "pointer";
  const xOf = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return (e.clientX - r.left) / r.width;
  };

  useStageLoop(canvasRef, true, (ctx, c, nowMs) => {
    paper(ctx, c);
    if (run.mode === "hand" && run.phase === "playing") drawVideoGhost(ctx, videoRef.current);
    const w = STAGE_W / NOTES.length;
    const palette = [c.pink, c.butter, c.mint, c.sky, c.lav];
    const flashing = nowMs < flashUntil.current;
    NOTES.forEach((n, i) => {
      const isTarget = run.phase === "playing" && i === target.current;
      const isActive = i === activeKey.current && run.phase === "playing";
      const lift = isActive ? 14 : 0;
      ctx.fillStyle = palette[i % palette.length]!;
      ctx.globalAlpha = isTarget ? 1 : 0.55;
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = isTarget ? 4 : 2.5;
      roundRect(ctx, i * w + 8, 40 - lift, w - 16, STAGE_H - 80, 22);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.fillStyle = c.ink;
      ctx.textAlign = "center";
      ctx.font = "700 46px 'Fraunces Variable', serif";
      ctx.fillText(n.name, i * w + w / 2, STAGE_H - 90 - lift);
      if (isTarget) {
        ctx.font = "600 30px 'Caveat Variable', cursive";
        const bob = Math.sin(nowMs / 160) * 6;
        ctx.fillText(flashing ? "got it!" : "find me", i * w + w / 2, 120 + bob);
        drawSticker(ctx, flashing ? "catlove" : "fish", i * w + w / 2, 165 + bob, 56);
      }
    });
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="notes"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[
        { label: "find", value: shown.target },
        { label: "matched", value: shown.score },
      ]}
      caption="Slide left and right until you land on the key that's wiggling."
      canvasProps={{
        onPointerDown: (e) => {
          if (pointerOk) pointAt(xOf(e));
        },
        onPointerMove: (e) => {
          if (pointerOk) pointAt(xOf(e));
        },
        onPointerLeave: () => {
          if (pointerOk) pointAt(null);
        },
      }}
    />
  );
}
