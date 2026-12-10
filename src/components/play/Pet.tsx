"use client";

import { useCallback, useRef, useState } from "react";
import { mirror, newPet, petStroke, smoothPt, type Landmark, type PetState, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { drawSticker } from "./stickerCanvas";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

// the cat's back, in stage coordinates
const BACK = { x0: 0.18, x1: 0.82, y0: 0.3, y1: 0.78 };
const inBack = (p: Pt) => p.x >= BACK.x0 && p.x <= BACK.x1 && p.y >= BACK.y0 && p.y <= BACK.y1;

export function Pet() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audio = useRef<AudioContext | null>(null);
  const pet = useRef<PetState>(newPet());
  const cursor = useRef<Pt | null>(null);
  const hand = useRef<Landmark[] | null>(null);
  const score = useRef(0);
  const happyUntil = useRef(0);
  const hearts = useRef<{ x: number; y: number; born: number }[]>([]);
  const [shown, setShown] = useState(0);
  const { run, phaseRef } = useRun("pet", () => score.current);

  const purr = useCallback(() => {
    const ctx = audio.current;
    if (!ctx) return;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 300 + Math.random() * 60;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.27);
  }, []);

  const move = useCallback(
    (p: Pt, nowMs: number) => {
      if (phaseRef.current !== "playing") return;
      if (!inBack(p)) {
        pet.current = newPet();
        return;
      }
      const r = petStroke(pet.current, p.x);
      pet.current = r.state;
      if (r.stroke) {
        score.current += 1;
        happyUntil.current = nowMs + 700;
        hearts.current = [...hearts.current.slice(-8), { x: p.x * STAGE_W, y: p.y * STAGE_H, born: nowMs }];
        setShown(score.current);
        purr();
      }
    },
    [phaseRef, purr],
  );

  const onFrame = useCallback(
    (lm: Landmark[] | null) => {
      hand.current = lm;
      if (!lm || phaseRef.current !== "playing") {
        cursor.current = null;
        return;
      }
      // the palm centre is steadier than a fingertip for sweeping
      const palm = mirror({ x: (lm[0]!.x + lm[9]!.x) / 2, y: (lm[0]!.y + lm[9]!.y) / 2 });
      const p = smoothPt(cursor.current, palm, 0.5);
      cursor.current = p;
      move(p, performance.now());
    },
    [move, phaseRef],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    audio.current ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    void audio.current.resume();
    score.current = 0;
    pet.current = newPet();
    cursor.current = null;
    hearts.current = [];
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
    paper(ctx, c);
    if (run.mode === "hand" && playing) drawVideoGhost(ctx, videoRef.current);
    const happy = nowMs < happyUntil.current;
    const cx = STAGE_W / 2;
    const cy = STAGE_H * 0.54;

    // a loaf of a pink cat: soft pink, thick black outline
    ctx.fillStyle = "#fff1f8";
    ctx.strokeStyle = "#14051f";
    ctx.lineWidth = 6;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 40, 270, 150, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath(); // head
    ctx.ellipse(cx - 150, cy - 70, 100, 86, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (const dx of [-215, -90]) {
      ctx.beginPath(); // ears
      ctx.moveTo(cx + dx, cy - 110);
      ctx.lineTo(cx + dx + 22 * Math.sign(dx + 150), cy - 190);
      ctx.lineTo(cx + dx + 56 * Math.sign(dx + 150), cy - 120);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = "#f56fa8"; // the bow, on the left ear
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 193, cy - 168);
    ctx.lineTo(cx - 238, cy - 190);
    ctx.lineTo(cx - 232, cy - 142);
    ctx.closePath();
    ctx.moveTo(cx - 193, cy - 168);
    ctx.lineTo(cx - 148, cy - 190);
    ctx.lineTo(cx - 154, cy - 142);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 193, cy - 168, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath(); // eyes
    if (happy) {
      ctx.arc(cx - 185, cy - 72, 14, Math.PI * 1.1, Math.PI * 1.9);
      ctx.moveTo(cx - 101 + 14, cy - 72);
      ctx.arc(cx - 115, cy - 72, 14, Math.PI * 1.1, Math.PI * 1.9);
    } else {
      ctx.moveTo(cx - 195, cy - 72);
      ctx.lineTo(cx - 172, cy - 72);
      ctx.moveTo(cx - 128, cy - 72);
      ctx.lineTo(cx - 105, cy - 72);
    }
    ctx.stroke();
    ctx.beginPath(); // smile
    ctx.arc(cx - 150, cy - 50, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 4;
    ctx.fillStyle = "#ff9ec7";
    ctx.globalAlpha = 0.7;
    for (const dx of [-195, -105]) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy - 45, 14, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    hearts.current = hearts.current.filter((h) => nowMs - h.born < 900);
    for (const h of hearts.current) {
      const t = (nowMs - h.born) / 900;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = c.pink;
      drawSticker(ctx, "heart", h.x, h.y - t * 70, 40);
    }
    ctx.globalAlpha = 1;
    if (playing) {
      ctx.fillStyle = c.ink;
      ctx.font = "600 28px 'Caveat Variable', cursive";
      ctx.textAlign = "center";
      ctx.fillText(happy ? "purrrr…" : "sweep side to side across the back", cx, STAGE_H - 26);
    }
    if (cursor.current && playing) drawCursor(ctx, cursor.current, c, inBack(cursor.current));
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="pet"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "pets", value: shown }]}
      caption="Slow, big sweeps. The cat can tell."
      canvasProps={{
        onPointerMove: (e) => {
          if (!pointerOk) return;
          const p = toStage(e);
          cursor.current = p;
          move(p, performance.now());
        },
      }}
    />
  );
}
