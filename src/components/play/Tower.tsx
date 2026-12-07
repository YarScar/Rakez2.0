"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type * as T from "three";
import { mirror, newPinch, pinchDistance, slide, smoothPt, trimBlock, updatePinch, type Landmark, type PinchState, type Pt } from "@/lib/play/logic";
import { STAGE_H, STAGE_W, drawCursor, drawHand, drawVideoGhost, paper, useStageLoop } from "./draw";
import { RunShell } from "./RunShell";
import { createScene3D, type Scene3D } from "./three";
import { useHandTracker } from "./useHandTracker";
import { useRun, type InputMode } from "./useRun";

const H = 0.5; // block height
const RANGE = 3.4; // how far the block slides each way
const BASE = 3;

interface Top {
  cx: number;
  cz: number;
  wx: number;
  wz: number;
}
interface Faller {
  mesh: T.Mesh;
  vy: number;
  spin: number;
}

export function Tower() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const s3 = useRef<Scene3D | null>(null);
  const placed = useRef<T.Mesh[]>([]);
  const moving = useRef<T.Mesh | null>(null);
  const fallers = useRef<Faller[]>([]);
  const top = useRef<Top>({ cx: 0, cz: 0, wx: BASE, wz: BASE });
  const level = useRef(0);
  const phase = useRef(0);
  const over = useRef(false);
  const score = useRef(0);
  const camY = useRef(0);
  const lastT = useRef(0);
  const flashUntil = useRef(0);
  const cursor = useRef<Pt | null>(null);
  const pinch = useRef<PinchState>(newPinch());
  const hand = useRef<Landmark[] | null>(null);
  const [shown, setShown] = useState(0);
  const [ready, setReady] = useState<"loading" | "ready" | "failed">("loading");
  const { run, phaseRef } = useRun("tower", () => score.current);
  const finish = run.finish;

  const colorFor = (n: number) => new (s3.current!.THREE.Color)().setHSL(((n * 31) % 360) / 360, 0.62, 0.74);

  const addBlock = useCallback((x: number, y: number, z: number, wx: number, wz: number, n: number) => {
    const s = s3.current!;
    const mesh = new s.THREE.Mesh(new s.THREE.BoxGeometry(1, 1, 1), new s.THREE.MeshStandardMaterial({ color: colorFor(n), roughness: 0.55 }));
    mesh.scale.set(wx, H, wz);
    mesh.position.set(x, y, z);
    s.scene.add(mesh);
    return mesh;
  }, []);

  const reset = useCallback(() => {
    const s = s3.current;
    if (!s) return;
    for (const m of [...placed.current, ...fallers.current.map((f) => f.mesh), ...(moving.current ? [moving.current] : [])]) {
      s.scene.remove(m);
      m.geometry.dispose();
      (m.material as T.Material).dispose();
    }
    placed.current = [];
    fallers.current = [];
    top.current = { cx: 0, cz: 0, wx: BASE, wz: BASE };
    level.current = 0;
    phase.current = 0;
    over.current = false;
    score.current = 0;
    camY.current = 0;
    placed.current.push(addBlock(0, 0, 0, BASE, BASE, 0));
    moving.current = addBlock(-RANGE, H, 0, BASE, BASE, 1);
  }, [addBlock]);

  useEffect(() => {
    let dead = false;
    let made: Scene3D | null = null;
    createScene3D(STAGE_W, STAGE_H, 38).then(
      (s) => {
        if (dead) return s.dispose();
        made = s;
        s3.current = s;
        reset();
        setReady("ready");
      },
      () => !dead && setReady("failed"),
    );
    return () => {
      dead = true;
      made?.dispose();
      s3.current = null;
    };
  }, [reset]);

  const drop = useCallback(() => {
    const s = s3.current;
    const m = moving.current;
    if (!s || !m || over.current || phaseRef.current !== "playing") return;
    const n = level.current;
    const alongX = n % 2 === 0;
    const pos = slide(phase.current, RANGE);
    const t = top.current;
    const r = alongX ? trimBlock(t.cx, t.wx, pos, t.wx) : trimBlock(t.cz, t.wz, pos, t.wz);
    if (!r) {
      over.current = true;
      fallers.current.push({ mesh: m, vy: 0, spin: 0.04 });
      moving.current = null;
      setTimeout(() => void finish(), 900);
      return;
    }
    const y = (n + 1) * H;
    const next: Top = alongX ? { cx: r.center, cz: t.cz, wx: r.width, wz: t.wz } : { cx: t.cx, cz: r.center, wx: t.wx, wz: r.width };
    m.scale.set(next.wx, H, next.wz);
    m.position.set(next.cx, y, next.cz);
    placed.current.push(m);
    if (r.cut) {
      const cx = alongX ? r.cut.center : next.cx;
      const cz = alongX ? next.cz : r.cut.center;
      const piece = addBlock(cx, y, cz, alongX ? r.cut.width : next.wx, alongX ? next.wz : r.cut.width, n + 1);
      fallers.current.push({ mesh: piece, vy: 0, spin: (alongX ? 1 : -1) * 0.03 });
    }
    top.current = next;
    level.current = n + 1;
    score.current += r.perfect ? 2 : 1;
    if (r.perfect) flashUntil.current = performance.now() + 800;
    setShown(score.current);
    phase.current = 0;
    moving.current = addBlock(n % 2 === 0 ? next.cx : -RANGE, y + H, n % 2 === 0 ? -RANGE : next.cz, next.wx, next.wz, n + 2);
  }, [addBlock, finish, phaseRef]);

  // keyboard: space drops the block
  useEffect(() => {
    if (run.phase !== "playing") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        drop();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run.phase, drop]);

  const onFrame = useCallback(
    (lm: Landmark[] | null, frame: { w: number; h: number }) => {
      hand.current = lm;
      if (!lm || phaseRef.current !== "playing") {
        cursor.current = null;
        return;
      }
      const a = lm[4]!;
      const b = lm[8]!;
      cursor.current = smoothPt(cursor.current, mirror({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
      const r = updatePinch(pinch.current, pinchDistance(lm, frame));
      pinch.current = r.state;
      if (r.event === "down") drop();
    },
    [drop, phaseRef],
  );
  const { tracker, videoRef } = useHandTracker(onFrame);

  const begin = (m: InputMode) => {
    reset();
    pinch.current = newPinch();
    cursor.current = null;
    lastT.current = performance.now();
    setShown(0);
    run.begin(m);
  };

  const pointerOk = run.phase === "playing" && run.mode === "pointer";

  useStageLoop(canvasRef, true, (ctx, c, nowMs) => {
    const dt = Math.min(0.05, (nowMs - lastT.current) / 1000 || 0.016);
    lastT.current = nowMs;
    const playing = run.phase === "playing";
    const s = s3.current;

    if (s) {
      if (playing && !over.current && moving.current) {
        phase.current += (2.2 + Math.min(level.current, 24) * 0.15) * dt;
        const pos = slide(phase.current, RANGE);
        if (level.current % 2 === 0) moving.current.position.x = pos;
        else moving.current.position.z = pos;
      }
      fallers.current = fallers.current.map((f) => {
        const vy = f.vy - 24 * dt;
        f.mesh.position.y += vy * dt;
        f.mesh.rotation.z += f.spin;
        f.mesh.rotation.x += f.spin * 0.6;
        return { ...f, vy };
      });
      fallers.current = fallers.current.filter((f) => {
        if (f.mesh.position.y > -20) return true;
        s.scene.remove(f.mesh);
        f.mesh.geometry.dispose();
        (f.mesh.material as T.Material).dispose();
        return false;
      });
      const targetY = level.current * H;
      camY.current += (targetY - camY.current) * Math.min(1, dt * 3);
      s.camera.position.set(6.4, camY.current + 4.6, 6.4);
      s.camera.lookAt(0, camY.current + 0.8, 0);
    }

    paper(ctx, c);
    if (run.mode === "hand" && playing) drawVideoGhost(ctx, videoRef.current);
    if (s) ctx.drawImage(s.render(), 0, 0, STAGE_W, STAGE_H);
    else {
      ctx.fillStyle = c.ink;
      ctx.textAlign = "center";
      ctx.font = "600 34px 'Caveat Variable', cursive";
      ctx.fillText(ready === "failed" ? "3D is not available in this browser" : "stacking blocks…", STAGE_W / 2, STAGE_H / 2);
    }
    ctx.fillStyle = c.ink;
    ctx.textAlign = "center";
    ctx.font = "600 32px 'Caveat Variable', cursive";
    if (nowMs < flashUntil.current) ctx.fillText("perfect! +2", STAGE_W / 2, 60);
    else if (playing && level.current === 0) ctx.fillText(run.mode === "hand" ? "pinch to drop the block" : "click (or press space) to drop", STAGE_W / 2, 60);
    if (cursor.current && run.mode === "hand") drawCursor(ctx, cursor.current, c, pinch.current.down);
    if (hand.current && run.mode === "hand") drawHand(ctx, hand.current, c);
  });

  return (
    <RunShell
      activity="tower"
      run={{ ...run, begin }}
      tracker={tracker}
      videoRef={videoRef}
      canvasRef={canvasRef}
      chips={[{ label: "height", value: shown }]}
      caption={ready === "failed" ? "This browser can't draw 3D (WebGL is needed)." : "Miss the tower completely and the round ends. Keep it squared up!"}
      canvasProps={{
        onPointerDown: () => {
          if (pointerOk) drop();
        },
      }}
    />
  );
}
