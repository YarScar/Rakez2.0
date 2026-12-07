"use client";

import { useEffect, useRef, type RefObject } from "react";
import { mirror, type Landmark, type Pt } from "@/lib/play/logic";

export const STAGE_W = 800;
export const STAGE_H = 600;

/** Colours read from the page's CSS variables so the games follow light and dark mode. */
export function themeColors(el: Element) {
  const cs = getComputedStyle(el);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    paper: v("--paper", "#fffdf8"),
    cream: v("--cream", "#fff7ee"),
    ink: v("--ink", "#3a2c4d"),
    soft: v("--ink-soft", "#6f6283"),
    pink: v("--pink", "#ffb3d1"),
    butter: v("--butter", "#ffe59a"),
    mint: v("--mint", "#b4e8d3"),
    sky: v("--sky", "#b8e0fb"),
    lav: v("--lav", "#cfc1fa"),
  };
}
export type Colors = ReturnType<typeof themeColors>;

/** Runs `draw` every animation frame while `active`. */
export function useStageLoop(canvasRef: RefObject<HTMLCanvasElement | null>, active: boolean, draw: (ctx: CanvasRenderingContext2D, c: Colors, nowMs: number) => void) {
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  });
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const tick = (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        ctx.save();
        ctx.clearRect(0, 0, STAGE_W, STAGE_H);
        drawRef.current(ctx, themeColors(canvas), now);
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, canvasRef]);
}

export function useImages(srcs: string[]): RefObject<(HTMLImageElement | null)[]> {
  const ref = useRef<(HTMLImageElement | null)[]>(srcs.map(() => null));
  useEffect(() => {
    srcs.forEach((src, i) => {
      const img = new Image();
      img.onload = () => {
        ref.current[i] = img;
      };
      img.src = src;
    });
    // srcs is a constant list in every caller
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

export const toPx = (p: Pt) => ({ x: p.x * STAGE_W, y: p.y * STAGE_H });

export function paper(ctx: CanvasRenderingContext2D, c: Colors) {
  ctx.fillStyle = c.cream;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  // faint dots, like the page behind it
  ctx.fillStyle = c.soft;
  ctx.globalAlpha = 0.12;
  for (let x = 20; x < STAGE_W; x += 32) for (let y = 20; y < STAGE_H; y += 32) ctx.fillRect(x, y, 2, 2);
  ctx.globalAlpha = 1;
}

export function drawVideoGhost(ctx: CanvasRenderingContext2D, video: HTMLVideoElement | null) {
  if (!video || video.readyState < 2) return;
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.translate(STAGE_W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, STAGE_W, STAGE_H);
  ctx.restore();
}

const BONES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 13], [13, 17], [0, 17],
  [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16],
  [17, 18], [18, 19], [19, 20],
];

export function drawHand(ctx: CanvasRenderingContext2D, lm: readonly Landmark[], c: Colors) {
  ctx.lineCap = "round";
  ctx.strokeStyle = c.lav;
  ctx.lineWidth = 6;
  for (const [a, b] of BONES) {
    const p = lm[a];
    const q = lm[b];
    if (!p || !q) continue;
    const pa = toPx(mirror(p));
    const qa = toPx(mirror(q));
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(qa.x, qa.y);
    ctx.stroke();
  }
  ctx.fillStyle = c.pink;
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 2;
  lm.forEach((p) => {
    const a = toPx(mirror(p));
    ctx.beginPath();
    ctx.arc(a.x, a.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
}

/** The little paw cursor. Squishes when pinching. */
export function drawCursor(ctx: CanvasRenderingContext2D, p: Pt, c: Colors, down: boolean) {
  const { x, y } = toPx(p);
  const r = down ? 17 : 22;
  ctx.fillStyle = down ? c.pink : c.butter;
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(x, y + 3, r, r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  for (const [dx, dy] of [[-r * 0.9, -r * 0.9], [-r * 0.32, -r * 1.3], [r * 0.32, -r * 1.3], [r * 0.9, -r * 0.9]] as const) {
    ctx.beginPath();
    ctx.arc(x + dx, y + dy + 3, r * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
