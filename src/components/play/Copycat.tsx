"use client";

import { useCallback, useRef, useState } from "react";
import { extendSequence, mirror, padAt, smoothPt, type Landmark, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, roundRect, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { drawSticker } from "./stickerCanvas";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

const FREQ = [262, 330, 392, 523];
const STEP_MS = 700;
const DWELL_MS = 550;

type Mode = "watch" | "play" | "oops";

export function Copycat() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const seq = useRef<number[]>([]);
  const mode = useRef<Mode>("watch");
  const modeSince = useRef(0);
  const typed = useRef(0);
  const lit = useRef<{ pad: number; until: number } | null>(null);
  const shownSteps = useRef(0);
  const best = useRef(0);
  const cursor = useRef<Pt | null>(null);
  const dwell = useRef<{ pad: number; since: number; spent: boolean } | null>(null);
  const hand = useRef<Landmark[] | null>(null);
  const [round, setRound] = useState(0);
  const [msg, setMsg] = useState("Watch the pattern…");
  const { run, phaseRef } = useRun("copycat", () => best.current);

  const tone = useCallback((i: number, bad = false) => {
    const ctx = audio.current;
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = bad ? "sawtooth" : "triangle";
    osc.frequency.value = bad ? 110 : FREQ[i]!;
    gain.gain.setValueAtTime(0.22, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
  }, []);

  const startWatch = useCallback((nowMs: number) => {
    mode.current = "watch";
    modeSince.current = nowMs;
    shownSteps.current = 0;
    typed.current = 0;
    setMsg("Watch the pattern…");
  }, []);

  const press = useCallback(
    (pad: number, nowMs: number) => {
      if (phaseRef.current !== "playing" || mode.current !== "play") return;
      lit.current = { pad, until: nowMs + 260 };
      if (pad === seq.current[typed.current]) {
        tone(pad);
        typed.current += 1;
        if (typed.current === seq.current.length) {
          best.current = Math.max(best.current, seq.current.length);
          setRound(best.current);
          seq.current = extendSequence(seq.current);
          setMsg("Nice! One step longer…");
          mode.current = "oops"; // brief pause before the next pattern
          modeSince.current = nowMs;
          setTimeout(() => startWatch(performance.now()), 900);
        }
      } else {
        tone(0, true);
        setMsg("Oops. Back to the start.");
        seq.current = extendSequence([]);
        mode.current = "oops";
        modeSince.current = nowMs;
        setTimeout(() => startWatch(performance.now()), 1100);
      }
    },
    [phaseRef, startWatch, tone],
  );

  const onFrame = useCallback(
    (lm: Landmark[] | null) => {
      hand.current = lm;
      if (!lm || phaseRef.current !== "playing") {
        cursor.current = null;
        dwell.current = null;
        return;
      }
      cursor.current = smoothPt(cursor.current, mirror(lm[8]!), 0.6);
    },
    [phaseRef],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    audio.current ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    void audio.current.resume();
    seq.current = extendSequence([]);
    best.current = 0;
    cursor.current = null;
    dwell.current = null;
    lit.current = null;
    setRound(0);
    startWatch(performance.now());
    run.begin(m);
  };

  const pointerOk = run.phase === "playing" && run.mode === "pointer";
  const toStage = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  useStageLoop(canvasRef, true, (ctx, c, nowMs) => {
    const playing = run.phase === "playing";
    if (playing && mode.current === "watch") {
      const step = Math.floor((nowMs - modeSince.current - 500) / STEP_MS);
      if (step >= 0 && step < seq.current.length && step >= shownSteps.current) {
        shownSteps.current = step + 1;
        lit.current = { pad: seq.current[step]!, until: nowMs + STEP_MS * 0.6 };
        tone(seq.current[step]!);
      }
      if (step >= seq.current.length) {
        mode.current = "play";
        modeSince.current = nowMs;
        typed.current = 0;
        setMsg("Your turn!");
      }
    }
    // hand: hovering over a pad for a moment presses it
    if (playing && run.mode === "hand" && mode.current === "play" && cursor.current) {
      const pad = padAt(cursor.current);
      const d = dwell.current;
      if (pad === null) dwell.current = null;
      else if (!d || d.pad !== pad) dwell.current = { pad, since: nowMs, spent: false };
      else if (!d.spent && nowMs - d.since >= DWELL_MS) {
        d.spent = true;
        press(pad, nowMs);
      }
    }

    paper(ctx, c);
    if (run.mode === "hand" && playing) drawVideoGhost(ctx, videoRef.current);
    const palette = [c.pink, c.butter, c.mint, c.sky];
    for (let i = 0; i < 4; i++) {
      const x = (i % 2 === 0 ? 0.1 : 0.52) * STAGE_W;
      const y = (i < 2 ? 0.08 : 0.52) * STAGE_H;
      const on = lit.current?.pad === i && nowMs < lit.current.until;
      const hovering = run.mode === "hand" && dwell.current?.pad === i && mode.current === "play";
      ctx.fillStyle = palette[i]!;
      ctx.globalAlpha = on ? 1 : 0.42;
      ctx.strokeStyle = c.ink;
      ctx.lineWidth = on ? 5 : 3;
      roundRect(ctx, x, y, 0.38 * STAGE_W, 0.4 * STAGE_H, 28);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      if (hovering && dwell.current && !dwell.current.spent) {
        const f = Math.min(1, (nowMs - dwell.current.since) / DWELL_MS);
        ctx.fillStyle = c.ink;
        ctx.globalAlpha = 0.25;
        ctx.fillRect(x + 16, y + 0.4 * STAGE_H - 26, (0.38 * STAGE_W - 32) * f, 8);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = c.ink;
      ctx.textAlign = "center";
      drawSticker(ctx, (["fish", "mouse", "yarn", "paw"] as const)[i]!, x + 0.19 * STAGE_W, y + 0.2 * STAGE_H, 96);
    }
    if (cursor.current && run.mode === "hand" && playing) drawCursor(ctx, cursor.current, c, false);
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="copycat"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "longest", value: round }]}
      caption={msg}
      canvasProps={{
        onPointerDown: (e) => {
          if (!pointerOk) return;
          const pad = padAt(toStage(e));
          if (pad !== null) press(pad, performance.now());
        },
      }}
    />
  );
}
