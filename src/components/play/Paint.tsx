"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PAINT_COLS, PAINT_ROWS, mirror, newPinch, paintCell, paintPoints, pinchDistance, smoothPt, updatePinch, type Landmark, type PinchState, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, toPx, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

const HUES = ["#f7b6cf", "#fbe29a", "#b4e8d3", "#b8e0fb", "#cfc1fa"];

export function Paint() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLCanvasElement | null>(null);
  const covered = useRef(new Set<number>());
  const cursor = useRef<Pt | null>(null);
  const last = useRef<Pt | null>(null);
  const down = useRef(false);
  const pinch = useRef<PinchState>(newPinch());
  const hand = useRef<Landmark[] | null>(null);
  const colorIdx = useRef(0);
  const [shown, setShown] = useState(0);
  const { run, phaseRef } = useRun("paint", () => paintPoints(covered.current.size));

  // the paint lives on its own canvas so the stage can redraw the paper behind it every frame
  useEffect(() => {
    const el = document.createElement("canvas");
    el.width = STAGE_W;
    el.height = STAGE_H;
    layer.current = el;
    return () => {
      layer.current = null;
    };
  }, []);

  const stroke = useCallback(
    (p: Pt) => {
      const ctx = layer.current?.getContext("2d");
      if (!ctx || phaseRef.current !== "playing") return;
      const from = toPx(last.current ?? p);
      const to = toPx(p);
      ctx.strokeStyle = HUES[colorIdx.current % HUES.length]!;
      ctx.lineWidth = 34;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      // cover every cell along the segment so fast strokes don't skip patches
      const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 12));
      for (let i = 0; i <= steps; i++) {
        const q = { x: (from.x + ((to.x - from.x) * i) / steps) / STAGE_W, y: (from.y + ((to.y - from.y) * i) / steps) / STAGE_H };
        const cell = paintCell(q);
        if (cell !== null) covered.current.add(cell);
      }
      last.current = p;
      setShown(covered.current.size);
    },
    [phaseRef],
  );

  const lift = () => {
    down.current = false;
    last.current = null;
    colorIdx.current += 1; // a fresh colour for the next stroke
  };

  const onFrame = useCallback(
    (lm: Landmark[] | null, frame: { w: number; h: number }) => {
      hand.current = lm;
      if (!lm || phaseRef.current !== "playing") {
        cursor.current = null;
        if (down.current) lift();
        return;
      }
      const a = lm[4]!;
      const b = lm[8]!;
      const p = smoothPt(cursor.current, mirror({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), 0.55);
      cursor.current = p;
      const r = updatePinch(pinch.current, pinchDistance(lm, frame));
      pinch.current = r.state;
      if (r.event === "down") down.current = true;
      if (r.event === "up") lift();
      if (down.current) stroke(p);
    },
    [stroke, phaseRef],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    layer.current?.getContext("2d")?.clearRect(0, 0, STAGE_W, STAGE_H);
    covered.current = new Set();
    cursor.current = null;
    last.current = null;
    down.current = false;
    pinch.current = newPinch();
    setShown(0);
    run.begin(m);
  };

  const pointerOk = run.phase === "playing" && run.mode === "pointer";
  const toStage = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  useStageLoop(canvasRef, true, (ctx, c) => {
    paper(ctx, c);
    if (run.mode === "hand" && run.phase === "playing") drawVideoGhost(ctx, videoRef.current);
    // faint patch grid so you can see what is left to cover
    ctx.strokeStyle = c.soft;
    ctx.globalAlpha = 0.18;
    ctx.lineWidth = 1;
    for (let i = 1; i < PAINT_COLS; i++) {
      ctx.beginPath();
      ctx.moveTo((i * STAGE_W) / PAINT_COLS, 0);
      ctx.lineTo((i * STAGE_W) / PAINT_COLS, STAGE_H);
      ctx.stroke();
    }
    for (let j = 1; j < PAINT_ROWS; j++) {
      ctx.beginPath();
      ctx.moveTo(0, (j * STAGE_H) / PAINT_ROWS);
      ctx.lineTo(STAGE_W, (j * STAGE_H) / PAINT_ROWS);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (layer.current) ctx.drawImage(layer.current, 0, 0);
    if (cursor.current) drawCursor(ctx, cursor.current, c, down.current);
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="paint"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "points", value: paintPoints(shown) }]}
      caption={`${Math.round((shown / (PAINT_COLS * PAINT_ROWS)) * 100)}% of the page covered. Every stroke gets a new colour.`}
      canvasProps={{
        onPointerDown: (e) => {
          if (!pointerOk) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = toStage(e);
          cursor.current = p;
          down.current = true;
          stroke(p);
        },
        onPointerMove: (e) => {
          if (!pointerOk) return;
          const p = toStage(e);
          cursor.current = p;
          if (down.current) stroke(p);
        },
        onPointerUp: () => lift(),
        onPointerCancel: () => lift(),
      }}
    />
  );
}
