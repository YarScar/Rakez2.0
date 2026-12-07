"use client";

import { useCallback, useRef, useState } from "react";
import { CAKE, MAX_CANDLES, candlesDone, drop, grab, mirror, newCandles, newPinch, pinchDistance, smoothPt, updatePinch, type Landmark, type PinchState, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, roundRect, toPx, useImages, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

const CANDLE_BOX = 120;

export function Candles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const game = useRef(newCandles());
  const cursor = useRef<Pt | null>(null);
  const holding = useRef(false);
  const pinch = useRef<PinchState>(newPinch());
  const hand = useRef<Landmark[] | null>(null);
  const [placed, setPlaced] = useState(0);
  const [msg, setMsg] = useState("");
  const images = useImages(["/play/cake.png", "/play/candle.png"]);
  const { run, phaseRef } = useRun("candles", () => game.current.placed.length);
  const finish = run.finish;

  const grabAt = useCallback((p: Pt) => {
    const next = grab(game.current, p);
    if (next !== game.current) {
      game.current = next;
      setMsg("Got one! Carry it to the cake.");
    }
  }, []);

  const dropAt = useCallback(
    (p: Pt) => {
      const r = drop(game.current, p);
      game.current = r.state;
      if (r.outcome === "placed") {
        setPlaced(r.state.placed.length);
        setMsg("Candle on! Nice.");
        if (candlesDone(r.state)) void finish();
      } else if (r.outcome === "returned") {
        setMsg("Back in the box. Try dropping it on the cake.");
      }
    },
    [finish],
  );

  const onFrame = useCallback(
    (lm: Landmark[] | null, frame: { w: number; h: number }) => {
      hand.current = lm;
      if (!lm || phaseRef.current !== "playing") {
        cursor.current = null;
        return;
      }
      const a = lm[4]!;
      const b = lm[8]!;
      const mid = mirror({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      const p = smoothPt(cursor.current, mid);
      cursor.current = p;
      const r = updatePinch(pinch.current, pinchDistance(lm, frame));
      pinch.current = r.state;
      holding.current = r.state.down;
      if (r.event === "down") grabAt(p);
      if (r.event === "up") dropAt(p);
    },
    [grabAt, dropAt, phaseRef],
  );

  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    game.current = newCandles();
    pinch.current = newPinch();
    holding.current = false;
    cursor.current = null;
    setPlaced(0);
    setMsg(m === "hand" ? "Pinch a candle to pick it up." : "Press and hold a candle to pick it up.");
    run.begin(m);
  };

  const toStage = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const pointerOk = run.phase === "playing" && run.mode === "pointer";

  useStageLoop(canvasRef, true, (ctx, c) => {
    paper(ctx, c);
    if (run.mode === "hand" && run.phase === "playing") drawVideoGhost(ctx, videoRef.current);
    ctx.imageSmoothingEnabled = false;
    const [cakeImg, candleImg] = images.current;
    const s = game.current;

    // the cake, on a little plate
    const cx = CAKE.x * STAGE_W;
    const cy = CAKE.y * STAGE_H;
    const cw = CAKE.w * STAGE_W;
    const ch = CAKE.h * STAGE_H;
    ctx.fillStyle = c.paper;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 3;
    roundRect(ctx, cx - 14, cy - 14, cw + 28, ch + 28, 26);
    ctx.fill();
    ctx.setLineDash([10, 8]);
    ctx.stroke();
    ctx.setLineDash([]);
    if (cakeImg) {
      const k = Math.min(cw / cakeImg.naturalWidth, ch / cakeImg.naturalHeight);
      const w = cakeImg.naturalWidth * k;
      const h = cakeImg.naturalHeight * k;
      ctx.drawImage(cakeImg, cx + (cw - w) / 2, cy + (ch - h) / 2, w, h);
    }

    // the candle box
    ctx.fillStyle = c.ink;
    ctx.font = "600 26px 'Caveat Variable', cursive";
    ctx.textAlign = "center";
    ctx.fillText("candle box", 0.14 * STAGE_W, 0.1 * STAGE_H);

    const drawCandle = (x: number, y: number, rot = 0, alpha = 1) => {
      if (!candleImg) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(candleImg, -CANDLE_BOX / 2, -CANDLE_BOX / 2, CANDLE_BOX, CANDLE_BOX);
      ctx.restore();
    };

    for (const slot of s.tray) {
      const isPlaced = s.placed.some((p) => p.id === slot.id);
      const p = toPx(slot);
      ctx.strokeStyle = c.soft;
      ctx.globalAlpha = 0.5;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 50, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      if (!isPlaced && s.held !== slot.id) drawCandle(p.x, p.y);
    }
    for (const pc of s.placed) {
      const p = toPx(pc);
      drawCandle(p.x, p.y, pc.rotation);
    }

    const cur = cursor.current;
    if (cur) {
      if (s.held !== null) {
        const p = toPx(cur);
        drawCandle(p.x, p.y - 20, 0, 0.95);
      }
      drawCursor(ctx, cur, c, holding.current);
    }
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="candles"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "candles", value: `${placed}/${MAX_CANDLES}` }]}
      caption={msg}
      canvasProps={{
        onPointerDown: (e) => {
          if (!pointerOk) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = toStage(e);
          cursor.current = p;
          holding.current = true;
          grabAt(p);
        },
        onPointerMove: (e) => {
          if (!pointerOk) return;
          cursor.current = toStage(e);
        },
        onPointerUp: (e) => {
          if (!pointerOk || !holding.current) return;
          holding.current = false;
          dropAt(toStage(e));
        },
        onPointerCancel: () => {
          holding.current = false;
          game.current = { ...game.current, held: null };
        },
      }}
    />
  );
}
